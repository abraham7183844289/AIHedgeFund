import { randomBytes, createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import type { AuthProvider } from "@arf-os/auth";
import { createId } from "@arf-os/contracts";
import { DEFAULT_EXECUTION_MODEL } from "@arf-os/paper-engine";
import { createAuthPreHandler } from "../auth.js";
import { NotFoundProblem, ProblemDetailsError } from "../problem-details.js";
import { beginIdempotentCommand, hashRequestBody } from "../idempotency.js";

const CreateForwardDeploymentSchema = z.object({
  quantityModel: z.enum(["fixed", "cash", "percent_of_equity"]),
  quantityValue: z.number().positive(),
  initialCapital: z.number().positive(),
});

/** Never returned in full after creation -- see maskToken below. */
function generateWebhookToken(): string {
  return `whk_${randomBytes(24).toString("hex")}`;
}

function maskToken(token: string): string {
  return `${token.slice(0, 6)}…${token.slice(-4)}`;
}

/**
 * CLAUDE.md section 27 item 15's forward-deployment lifecycle
 * (create/pause/complete/health/equity), scoped to a single named
 * execution model (@arf-os/paper-engine's DEFAULT_EXECUTION_MODEL) --
 * see apps/worker-forward's README "Known limitations" for why. Only
 * one strategy version may become a deployment: CLAUDE.md section
 * 3.4-style lifecycle gating requires `strategy_versions.status =
 * PAPER_APPROVED` before a deployment can be created, a real
 * database-checkable fact, not a UI-only restriction.
 */
export function registerForwardDeploymentRoutes(app: FastifyInstance, db: Database, authProvider: AuthProvider): void {
  const requireAuth = createAuthPreHandler(db, authProvider);

  app.post<{ Params: { id: string } }>("/v1/strategies/:id/forward-deployments", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.authContext!;
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length === 0) {
      throw new ProblemDetailsError(400, "MISSING_IDEMPOTENCY_KEY", "Missing Idempotency-Key", "This command requires an Idempotency-Key header.");
    }
    const body = CreateForwardDeploymentSchema.parse(request.body ?? {});
    const requestHash = hashRequestBody(body);

    const outcome = await beginIdempotentCommand<{ forwardDeploymentId: string; webhookToken: string }>(db, idempotencyKey, auth.userId, requestHash);
    if (outcome.kind === "REPLAY") {
      return outcome.response;
    }

    const { latestVersion, pineRevision, symbol, timeframe } = await loadDeploymentContext(db, request.params.id, auth.organisationId);
    if (!latestVersion) {
      throw new ProblemDetailsError(400, "NO_STRATEGY_VERSION", "Strategy has no version yet", "Cannot deploy a strategy before a version exists.");
    }
    // @arf-os/workflow's transition() (Phase 6) is the real, currently-functioning
    // lifecycle mechanism -- strategy_versions.status (the separate ApprovalStatusSchema
    // column) is never written by any existing code path, since strategy_versions is
    // UPDATE-blocked at the database level (packages/db's README "Immutability" bullet)
    // and nothing else assigns it. Gating on the latest workflow_transitions row instead
    // is the same real, checkable fact CLAUDE.md section 3.4 asks for, just through the
    // mechanism that actually works.
    const [latestTransition] = await db
      .select({ toState: schema.workflowTransitions.toState })
      .from(schema.workflowTransitions)
      .where(eq(schema.workflowTransitions.strategyVersionId, latestVersion.id))
      .orderBy(desc(schema.workflowTransitions.createdAt))
      .limit(1);
    if (latestTransition?.toState !== "PAPER_APPROVED") {
      throw new ProblemDetailsError(
        400,
        "NOT_PAPER_APPROVED",
        "Strategy version is not PAPER_APPROVED",
        `Forward deployments require the strategy version's latest workflow transition to reach PAPER_APPROVED (currently ${latestTransition?.toState ?? "no transitions yet"}).`,
      );
    }

    const webhookToken = generateWebhookToken();
    // Spec section 13.5: "record an alert-configuration hash." Approximated from the exact Pine source hash (if attached) plus symbol/timeframe -- the real TradingView alert snapshot isn't observable from this service (CLAUDE.md section 3.8: no browser automation).
    const alertConfigHash = `sha256:${createHash("sha256")
      .update(`${pineRevision?.sourceHash ?? latestVersion.definitionHash}:${symbol}:${timeframe}`)
      .digest("hex")}`;

    const forwardDeploymentId = createId<"ForwardDeploymentId">();
    await db.insert(schema.forwardDeployments).values({
      id: forwardDeploymentId,
      strategyVersionId: latestVersion.id,
      status: "ACTIVE",
      symbol,
      timeframe,
      webhookToken,
      alertConfigHash,
      initialCapital: body.initialCapital.toFixed(8),
      quantityModel: body.quantityModel,
      quantityValue: body.quantityValue.toFixed(8),
      fillModelVersion: DEFAULT_EXECUTION_MODEL.fillModelVersion,
      latencyModelVersion: DEFAULT_EXECUTION_MODEL.latencyModelVersion,
      slippageModelVersion: DEFAULT_EXECUTION_MODEL.slippageModelVersion,
      feeModelVersion: DEFAULT_EXECUTION_MODEL.feeModelVersion,
      startedAt: new Date(),
    });

    const response = { forwardDeploymentId, webhookToken };
    await outcome.recordResponse(response);
    reply.status(201);
    return response;
  });

  app.get<{ Params: { id: string } }>("/v1/strategies/:id/forward-deployments", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const { strategy } = await loadDeploymentContext(db, request.params.id, auth.organisationId);

    const versions = await db.select({ id: schema.strategyVersions.id }).from(schema.strategyVersions).where(eq(schema.strategyVersions.strategyId, strategy.id));
    if (versions.length === 0) return { items: [] };

    const rows = await db
      .select()
      .from(schema.forwardDeployments)
      .where(
        inArray(
          schema.forwardDeployments.strategyVersionId,
          versions.map((v) => v.id),
        ),
      )
      // createdAt alone isn't a stable tiebreaker for rows created within
      // the same millisecond (timestamptz's resolution) -- id (UUIDv7, so
      // itself chronologically ordered) breaks ties deterministically.
      .orderBy(desc(schema.forwardDeployments.createdAt), desc(schema.forwardDeployments.id));

    return { items: rows.map((row) => maskDeployment(row)) };
  });

  app.get<{ Params: { id: string } }>("/v1/forward-deployments/:id", { preHandler: requireAuth }, async (request) => {
    const deployment = await loadOwnedDeployment(db, request.params.id, request.authContext!.organisationId);
    return { deployment: maskDeployment(deployment) };
  });

  app.post<{ Params: { id: string } }>("/v1/forward-deployments/:id/pause", { preHandler: requireAuth }, async (request) => {
    const deployment = await loadOwnedDeployment(db, request.params.id, request.authContext!.organisationId);
    if (deployment.status !== "ACTIVE" && deployment.status !== "DEGRADED") {
      throw new ProblemDetailsError(400, "INVALID_STATE_TRANSITION", "Cannot pause this deployment", `Deployment is ${deployment.status}, not ACTIVE or DEGRADED.`);
    }
    await db.update(schema.forwardDeployments).set({ status: "PAUSED", pausedAt: new Date(), updatedAt: new Date() }).where(eq(schema.forwardDeployments.id, deployment.id));
    return { status: "PAUSED" };
  });

  app.post<{ Params: { id: string } }>("/v1/forward-deployments/:id/complete", { preHandler: requireAuth }, async (request) => {
    const deployment = await loadOwnedDeployment(db, request.params.id, request.authContext!.organisationId);
    if (deployment.status === "COMPLETED" || deployment.status === "CANCELLED" || deployment.status === "FAILED") {
      throw new ProblemDetailsError(400, "INVALID_STATE_TRANSITION", "Cannot complete this deployment", `Deployment is already terminal (${deployment.status}).`);
    }
    await db.update(schema.forwardDeployments).set({ status: "COMPLETED", completedAt: new Date(), updatedAt: new Date() }).where(eq(schema.forwardDeployments.id, deployment.id));
    return { status: "COMPLETED" };
  });

  app.get<{ Params: { id: string } }>("/v1/forward-deployments/:id/health", { preHandler: requireAuth }, async (request) => {
    const deployment = await loadOwnedDeployment(db, request.params.id, request.authContext!.organisationId);
    // A crude, documented heuristic (spec section 7.8's "last signal heartbeat" health check): an ACTIVE deployment with no heartbeat in the last 24h is STALE. Infrastructure staleness, not strategy performance -- CLAUDE.md section 16.3.
    const staleThresholdMs = 24 * 60 * 60 * 1000;
    const isStale = deployment.status === "ACTIVE" && (!deployment.lastHeartbeatAt || Date.now() - deployment.lastHeartbeatAt.getTime() > staleThresholdMs);
    return {
      status: deployment.status,
      healthStatus: deployment.status !== "ACTIVE" ? "N/A" : isStale ? "STALE" : "HEALTHY",
      lastHeartbeatAt: deployment.lastHeartbeatAt,
      lastSignalAt: deployment.lastSignalAt,
    };
  });

  app.get<{ Params: { id: string } }>("/v1/forward-deployments/:id/equity", { preHandler: requireAuth }, async (request) => {
    const deployment = await loadOwnedDeployment(db, request.params.id, request.authContext!.organisationId);
    const points = await db
      .select()
      .from(schema.forwardEquityPoints)
      .where(eq(schema.forwardEquityPoints.forwardDeploymentId, deployment.id))
      .orderBy(asc(schema.forwardEquityPoints.barTime));
    return { items: points };
  });
}

function maskDeployment<T extends { webhookToken: string }>(deployment: T): Omit<T, "webhookToken"> & { webhookToken: string } {
  return { ...deployment, webhookToken: maskToken(deployment.webhookToken) };
}

async function loadDeploymentContext(db: Database, strategyId: string, organisationId: string) {
  const [strategy] = await db
    .select()
    .from(schema.strategies)
    .where(and(eq(schema.strategies.id, strategyId), eq(schema.strategies.organisationId, organisationId)))
    .limit(1);
  if (!strategy) throw new NotFoundProblem("strategy", strategyId);

  const [latestVersion] = await db
    .select()
    .from(schema.strategyVersions)
    .where(eq(schema.strategyVersions.strategyId, strategy.id))
    .orderBy(desc(schema.strategyVersions.versionNumber))
    .limit(1);

  if (!latestVersion) return { strategy, latestVersion: null, pineRevision: null, symbol: "UNKNOWN", timeframe: "60" };

  const [campaign] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, strategy.campaignId)).limit(1);
  const symbol = campaign?.allowedSymbols[0] ?? "UNKNOWN";
  const timeframe = campaign?.allowedTimeframes[0] ?? "60";

  const [pineRevision] = await db
    .select()
    .from(schema.pineRevisions)
    .where(eq(schema.pineRevisions.strategyVersionId, latestVersion.id))
    .orderBy(desc(schema.pineRevisions.pineVersion))
    .limit(1);

  return { strategy, latestVersion, pineRevision: pineRevision ?? null, symbol, timeframe };
}

async function loadOwnedDeployment(db: Database, deploymentId: string, organisationId: string) {
  const [deployment] = await db.select().from(schema.forwardDeployments).where(eq(schema.forwardDeployments.id, deploymentId)).limit(1);
  if (!deployment) throw new NotFoundProblem("forward deployment", deploymentId);

  const [version] = await db.select().from(schema.strategyVersions).where(eq(schema.strategyVersions.id, deployment.strategyVersionId)).limit(1);
  const [strategy] = version
    ? await db.select().from(schema.strategies).where(and(eq(schema.strategies.id, version.strategyId), eq(schema.strategies.organisationId, organisationId))).limit(1)
    : [];
  if (!strategy) throw new NotFoundProblem("forward deployment", deploymentId);

  return deployment;
}
