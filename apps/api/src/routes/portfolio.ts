import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import type { AuthProvider } from "@arf-os/auth";
import { createId } from "@arf-os/contracts";
import { computeEquityCorrelation, computeConcentration, type EquityPoint } from "@arf-os/metrics";
import { createAuthPreHandler } from "../auth.js";
import { NotFoundProblem, ProblemDetailsError } from "../problem-details.js";
import { beginIdempotentCommand, hashRequestBody } from "../idempotency.js";

const CreateSnapshotSchema = z.object({
  name: z.string().min(1),
  strategyVersionIds: z.array(z.string().uuid()).min(2, "A portfolio snapshot needs at least 2 strategy versions to compare."),
});

/**
 * Spec section 7.11's Portfolio Researcher, scoped per
 * @arf-os/metrics' README: return correlation and symbol concentration
 * only. "Candidates" are strategies whose latest version's latest
 * workflow_transitions row reached PAPER_APPROVED -- the same real,
 * functioning lifecycle gate apps/api's forward-deployments routes use
 * (CLAUDE.md section 3.4), not the unwritten strategy_versions.status
 * column. Spec section 7.11's boundary note applies structurally: this
 * never writes back to strategy_versions or workflow_transitions, so it
 * cannot turn a rejected strategy into an approved one -- it only reads
 * already-approved strategies and computes evidence about them.
 */
export function registerPortfolioRoutes(app: FastifyInstance, db: Database, authProvider: AuthProvider): void {
  const requireAuth = createAuthPreHandler(db, authProvider);

  app.get("/v1/portfolio/candidates", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const strategies = await db.select().from(schema.strategies).where(eq(schema.strategies.organisationId, auth.organisationId));

    const candidates = await Promise.all(
      strategies.map(async (strategy) => {
        const [latestVersion] = await db
          .select()
          .from(schema.strategyVersions)
          .where(eq(schema.strategyVersions.strategyId, strategy.id))
          .orderBy(desc(schema.strategyVersions.versionNumber))
          .limit(1);
        if (!latestVersion) return null;

        const [latestTransition] = await db
          .select({ toState: schema.workflowTransitions.toState })
          .from(schema.workflowTransitions)
          .where(eq(schema.workflowTransitions.strategyVersionId, latestVersion.id))
          .orderBy(desc(schema.workflowTransitions.createdAt))
          .limit(1);
        if (latestTransition?.toState !== "PAPER_APPROVED") return null;

        const [latestRun] = await db
          .select({ id: schema.backtestRuns.id, symbolId: schema.backtestRuns.symbolId })
          .from(schema.backtestRuns)
          .where(and(eq(schema.backtestRuns.strategyVersionId, latestVersion.id), eq(schema.backtestRuns.status, "SUCCEEDED")))
          .orderBy(desc(schema.backtestRuns.createdAt))
          .limit(1);

        return {
          strategyId: strategy.id,
          strategyName: strategy.name,
          strategyVersionId: latestVersion.id,
          versionNumber: latestVersion.versionNumber,
          backtestRunId: latestRun?.id ?? null,
          symbol: latestRun?.symbolId ?? null,
        };
      }),
    );

    return { items: candidates.filter((c): c is NonNullable<typeof c> => c !== null) };
  });

  app.post("/v1/portfolio/snapshots", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.authContext!;
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length === 0) {
      throw new ProblemDetailsError(400, "MISSING_IDEMPOTENCY_KEY", "Missing Idempotency-Key", "This command requires an Idempotency-Key header.");
    }
    const body = CreateSnapshotSchema.parse(request.body);
    const requestHash = hashRequestBody(body);

    const outcome = await beginIdempotentCommand<{ portfolioSnapshotId: string }>(db, idempotencyKey, auth.userId, requestHash);
    if (outcome.kind === "REPLAY") return outcome.response;

    const candidates = await Promise.all(
      body.strategyVersionIds.map(async (strategyVersionId) => {
        const [version] = await db.select().from(schema.strategyVersions).where(eq(schema.strategyVersions.id, strategyVersionId)).limit(1);
        if (!version) throw new NotFoundProblem("strategy version", strategyVersionId);
        const [strategy] = await db
          .select()
          .from(schema.strategies)
          .where(and(eq(schema.strategies.id, version.strategyId), eq(schema.strategies.organisationId, auth.organisationId)))
          .limit(1);
        if (!strategy) throw new NotFoundProblem("strategy version", strategyVersionId);

        const [latestTransition] = await db
          .select({ toState: schema.workflowTransitions.toState })
          .from(schema.workflowTransitions)
          .where(eq(schema.workflowTransitions.strategyVersionId, strategyVersionId))
          .orderBy(desc(schema.workflowTransitions.createdAt))
          .limit(1);
        if (latestTransition?.toState !== "PAPER_APPROVED") {
          throw new ProblemDetailsError(400, "NOT_PAPER_APPROVED", "Strategy version is not PAPER_APPROVED", `${strategyVersionId} has not reached PAPER_APPROVED.`);
        }

        const [latestRun] = await db
          .select()
          .from(schema.backtestRuns)
          .where(and(eq(schema.backtestRuns.strategyVersionId, strategyVersionId), eq(schema.backtestRuns.status, "SUCCEEDED")))
          .orderBy(desc(schema.backtestRuns.createdAt))
          .limit(1);
        if (!latestRun) {
          throw new ProblemDetailsError(400, "NO_BACKTEST_RUN", "Strategy version has no completed backtest run", `${strategyVersionId} has no SUCCEEDED backtest run to compute a portfolio snapshot from.`);
        }

        const equityRows = await db.select().from(schema.equityPoints).where(eq(schema.equityPoints.backtestRunId, latestRun.id)).orderBy(schema.equityPoints.barTime);
        const equity: EquityPoint[] = equityRows.map((row) => ({ time: row.barTime, equity: Number(row.equityValue) }));

        return { strategyVersionId, symbol: latestRun.symbolId, equity };
      }),
    );

    const correlationMatrix: Array<{ a: string; b: string; status: string; correlation: number | null; sampleSize: number }> = [];
    for (let i = 0; i < candidates.length; i += 1) {
      for (let j = i + 1; j < candidates.length; j += 1) {
        const result = computeEquityCorrelation(candidates[i]!.equity, candidates[j]!.equity);
        correlationMatrix.push({ a: candidates[i]!.strategyVersionId, b: candidates[j]!.strategyVersionId, ...result });
      }
    }
    const symbolConcentration = computeConcentration(candidates.map((c) => c.symbol));

    const portfolioSnapshotId = createId<"PortfolioSnapshotId">();
    await db.insert(schema.portfolioSnapshots).values({
      id: portfolioSnapshotId,
      organisationId: auth.organisationId,
      name: body.name,
      strategyVersionIds: body.strategyVersionIds,
      correlationMatrix,
      symbolConcentration,
      generatedByUserId: auth.userId,
    });

    const response = { portfolioSnapshotId };
    await outcome.recordResponse(response);
    reply.status(201);
    return response;
  });

  app.get("/v1/portfolio/snapshots", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const rows = await db
      .select()
      .from(schema.portfolioSnapshots)
      .where(eq(schema.portfolioSnapshots.organisationId, auth.organisationId))
      .orderBy(desc(schema.portfolioSnapshots.createdAt));
    return { items: rows };
  });

  app.get<{ Params: { id: string } }>("/v1/portfolio/snapshots/:id", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const [row] = await db
      .select()
      .from(schema.portfolioSnapshots)
      .where(and(eq(schema.portfolioSnapshots.id, request.params.id), eq(schema.portfolioSnapshots.organisationId, auth.organisationId)))
      .limit(1);
    if (!row) throw new NotFoundProblem("portfolio snapshot", request.params.id);
    return { snapshot: row };
  });
}
