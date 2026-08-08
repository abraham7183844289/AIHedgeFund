import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import type { AuthProvider } from "@arf-os/auth";
import {
  createTradingViewVerification,
  runTradingViewParityCheck,
  getTradingViewVerification,
  listTradingViewVerifications,
  getParityReportsForVerification,
  getReportUploadsForVerification,
} from "@arf-os/tradingview";
import { createAuthPreHandler } from "../auth.js";
import { NotFoundProblem, ProblemDetailsError } from "../problem-details.js";
import { beginIdempotentCommand, hashRequestBody } from "../idempotency.js";

const CreateVerificationSchema = z.object({
  performanceSummaryCsv: z.string().min(1),
  listOfTradesCsv: z.string().min(1),
  settingsSnapshot: z.record(z.string(), z.unknown()).optional(),
});

/**
 * CLAUDE.md section 27 item 14's narrowed TradingView parity scope (see
 * @arf-os/tradingview's README): a single combined upload+compute call
 * per verification task, not the spec's multi-step upload wizard, and
 * no presigned object-store upload (CSV text goes directly in the
 * request body -- CLAUDE.md section 3.8's human-assisted MVP workflow).
 * pineHash is derived from the strategy version's latest attached Pine
 * revision, not accepted from the client -- CLAUDE.md section 13.2 step
 * 1 requires the operator to have already compiled the *exact* Pine
 * source in TradingView, so the hash has to trace back to a real
 * attached revision, never a client-supplied string.
 */
export function registerTradingViewVerificationRoutes(app: FastifyInstance, db: Database, authProvider: AuthProvider): void {
  const requireAuth = createAuthPreHandler(db, authProvider);

  app.post<{ Params: { id: string } }>("/v1/strategies/:id/tradingview-verifications", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.authContext!;
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length === 0) {
      throw new ProblemDetailsError(400, "MISSING_IDEMPOTENCY_KEY", "Missing Idempotency-Key", "This command requires an Idempotency-Key header.");
    }
    const body = CreateVerificationSchema.parse(request.body ?? {});
    const requestHash = hashRequestBody(body);

    const outcome = await beginIdempotentCommand<{ tradingviewVerificationId: string; parityReportId: string | null; rejectionReason: string | null }>(
      db,
      idempotencyKey,
      auth.userId,
      requestHash,
    );
    if (outcome.kind === "REPLAY") {
      return outcome.response;
    }

    const { latestVersion, symbol, timeframe, pineRevision } = await loadVerificationContext(db, request.params.id, auth.organisationId);
    if (!latestVersion) {
      throw new ProblemDetailsError(400, "NO_STRATEGY_VERSION", "Strategy has no version yet", "Cannot verify a strategy before a version exists.");
    }
    if (!pineRevision) {
      throw new ProblemDetailsError(400, "NO_PINE_REVISION", "Strategy version has no attached Pine source", "Cannot verify against TradingView before Pine source has been attached to this version.");
    }

    const { id: tradingviewVerificationId } = await createTradingViewVerification(db, {
      strategyVersionId: latestVersion.id,
      pineHash: pineRevision.sourceHash,
      symbol,
      timeframe,
      settingsSnapshot: body.settingsSnapshot ?? {},
    });

    const result = await runTradingViewParityCheck(db, {
      strategyVersionId: latestVersion.id,
      tradingviewVerificationId,
      performanceSummaryCsv: body.performanceSummaryCsv,
      listOfTradesCsv: body.listOfTradesCsv,
      uploadedByUserId: auth.userId,
    });

    const response = { tradingviewVerificationId, parityReportId: result.parityReportId, rejectionReason: result.rejectionReason };
    await outcome.recordResponse(response);
    reply.status(201);
    return response;
  });

  app.get<{ Params: { id: string } }>("/v1/strategies/:id/tradingview-verifications", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const { latestVersion } = await loadVerificationContext(db, request.params.id, auth.organisationId);
    if (!latestVersion) return { items: [] };

    const items = await listTradingViewVerifications(db, latestVersion.id);
    return { items };
  });

  app.get<{ Params: { id: string } }>("/v1/tradingview-verifications/:id", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const verification = await getTradingViewVerification(db, request.params.id);
    if (!verification) throw new NotFoundProblem("tradingview verification", request.params.id);

    // Organisation scoping: a tradingview_verifications row has no direct organisation_id column, so ownership is checked by walking strategy_version -> strategy -> organisation_id, the same cascade backtest-runs.ts/validation-reports.ts use.
    const [version] = await db.select().from(schema.strategyVersions).where(eq(schema.strategyVersions.id, verification.strategyVersionId)).limit(1);
    const [strategy] = version
      ? await db.select().from(schema.strategies).where(and(eq(schema.strategies.id, version.strategyId), eq(schema.strategies.organisationId, auth.organisationId))).limit(1)
      : [];
    if (!strategy) throw new NotFoundProblem("tradingview verification", request.params.id);

    const [reportUploads, parityReports] = await Promise.all([
      getReportUploadsForVerification(db, verification.id),
      getParityReportsForVerification(db, verification.id),
    ]);

    return { verification, reportUploads, parityReports };
  });
}

async function loadVerificationContext(db: Database, strategyId: string, organisationId: string) {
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

  if (!latestVersion) return { strategy, latestVersion: null, symbol: "UNKNOWN", timeframe: "60", pineRevision: null };

  const [campaign] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, strategy.campaignId)).limit(1);
  const symbol = campaign?.allowedSymbols[0] ?? "UNKNOWN";
  const timeframe = campaign?.allowedTimeframes[0] ?? "60";

  const [pineRevision] = await db
    .select()
    .from(schema.pineRevisions)
    .where(eq(schema.pineRevisions.strategyVersionId, latestVersion.id))
    .orderBy(desc(schema.pineRevisions.pineVersion))
    .limit(1);

  return { strategy, latestVersion, symbol, timeframe, pineRevision: pineRevision ?? null };
}
