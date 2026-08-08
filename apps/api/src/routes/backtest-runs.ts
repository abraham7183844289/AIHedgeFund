import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import type { AuthProvider } from "@arf-os/auth";
import { ReferenceRunner, standardFixtureDataset, persistBacktestResult } from "@arf-os/backtest-sdk";
import { createAuthPreHandler } from "../auth.js";
import { NotFoundProblem, ProblemDetailsError } from "../problem-details.js";
import { beginIdempotentCommand, hashRequestBody } from "../idempotency.js";

const TriggerBacktestRunSchema = z.object({
  fastLength: z.number().int().min(2).max(100).optional(),
  slowLength: z.number().int().min(3).max(200).optional(),
});

const runner = new ReferenceRunner();

/**
 * CLAUDE.md section 27 item 12's narrowed Backtest Lab scope (see
 * packages/backtest-sdk/README.md): a single strategy's runs, run
 * synchronously against the deterministic fixture dataset, not a real
 * multi-run campaign matrix. The POST route is this API's first write
 * endpoint, so it's also the first to need Idempotency-Key handling
 * (CLAUDE.md section 17.5).
 */
export function registerBacktestRunRoutes(app: FastifyInstance, db: Database, authProvider: AuthProvider): void {
  const requireAuth = createAuthPreHandler(db, authProvider);

  app.post<{ Params: { id: string } }>("/v1/strategies/:id/backtest-runs", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.authContext!;
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length === 0) {
      throw new ProblemDetailsError(400, "MISSING_IDEMPOTENCY_KEY", "Missing Idempotency-Key", "This command requires an Idempotency-Key header.");
    }
    const body = TriggerBacktestRunSchema.parse(request.body ?? {});
    const requestHash = hashRequestBody(body);

    const outcome = await beginIdempotentCommand<{ backtestRunId: string }>(db, idempotencyKey, auth.userId, requestHash);
    if (outcome.kind === "REPLAY") {
      return outcome.response;
    }

    const { strategy, latestVersion, sdl } = await loadStrategyContext(db, request.params.id, auth.organisationId);
    if (!latestVersion) {
      throw new ProblemDetailsError(400, "NO_STRATEGY_VERSION", "Strategy has no version yet", "Cannot run a backtest before a strategy version exists.");
    }

    const [campaign] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, strategy.campaignId)).limit(1);
    const symbol = campaign?.allowedSymbols[0] ?? "UNKNOWN";
    const timeframe = campaign?.allowedTimeframes[0] ?? "60";

    const result = await runner.run({
      strategyVersionId: latestVersion.id,
      source: latestVersion.definitionHash,
      manifest: sdl?.sdl ?? {},
      parameters: { fastLength: body.fastLength ?? 10, slowLength: body.slowLength ?? 30 },
      symbol,
      timeframe,
      datasetVersionId: "standard-fixture-v1",
      bars: standardFixtureDataset(),
      initialCapital: 10_000,
      costModel: { commissionType: "percent", commissionValue: 0.05, slippageTicks: 2 },
      executionModel: { fillModel: "next-bar-open" },
    });

    const { backtestRunId } = await persistBacktestResult(db, result, {
      strategyVersionId: latestVersion.id,
      symbolId: symbol,
      timeframe,
      datasetVersionId: "standard-fixture-v1",
      parameterSetId: `fast${body.fastLength ?? 10}-slow${body.slowLength ?? 30}`,
      artefactPrefix: `runs/${latestVersion.id}`,
      initialCapital: 10_000,
      triggeredByUserId: auth.userId,
    });

    const response = { backtestRunId };
    await outcome.recordResponse(response);
    reply.status(201);
    return response;
  });

  app.get<{ Params: { id: string } }>("/v1/strategies/:id/backtest-runs", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const { latestVersion } = await loadStrategyContext(db, request.params.id, auth.organisationId);
    if (!latestVersion) return { items: [] };

    const rows = await db
      .select()
      .from(schema.backtestRuns)
      .where(eq(schema.backtestRuns.strategyVersionId, latestVersion.id))
      .orderBy(desc(schema.backtestRuns.createdAt));
    return { items: rows };
  });

  app.get<{ Params: { id: string } }>("/v1/backtest-runs/:id", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const [run] = await db.select().from(schema.backtestRuns).where(eq(schema.backtestRuns.id, request.params.id)).limit(1);
    if (!run) throw new NotFoundProblem("backtest run", request.params.id);

    // Organisation scoping: a backtest_runs row has no direct organisation_id column, so ownership is checked by walking strategy_version -> strategy -> organisation_id, the same cascade the rest of the schema uses.
    const [version] = await db.select().from(schema.strategyVersions).where(eq(schema.strategyVersions.id, run.strategyVersionId)).limit(1);
    const [strategy] = version
      ? await db.select().from(schema.strategies).where(and(eq(schema.strategies.id, version.strategyId), eq(schema.strategies.organisationId, auth.organisationId))).limit(1)
      : [];
    if (!strategy) throw new NotFoundProblem("backtest run", request.params.id);

    const [tradeRows, equityRows, drawdownRows, metricRows] = await Promise.all([
      db.select().from(schema.trades).where(eq(schema.trades.backtestRunId, run.id)).orderBy(schema.trades.entryTime),
      db.select().from(schema.equityPoints).where(eq(schema.equityPoints.backtestRunId, run.id)).orderBy(schema.equityPoints.barTime),
      db.select().from(schema.drawdownPoints).where(eq(schema.drawdownPoints.backtestRunId, run.id)).orderBy(schema.drawdownPoints.barTime),
      db.select().from(schema.metricSnapshots).where(eq(schema.metricSnapshots.scopeId, run.id)),
    ]);

    return { run, trades: tradeRows, equityPoints: equityRows, drawdownPoints: drawdownRows, metrics: metricRows };
  });
}

async function loadStrategyContext(db: Database, strategyId: string, organisationId: string) {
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

  if (!latestVersion) return { strategy, latestVersion: null, sdl: null };

  const [sdl] = await db.select().from(schema.strategyDefinitions).where(eq(schema.strategyDefinitions.strategyVersionId, latestVersion.id)).limit(1);
  return { strategy, latestVersion, sdl: sdl ?? null };
}
