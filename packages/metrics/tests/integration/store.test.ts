import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { ingestBacktestRun } from "../../src/store.js";
import { HAND_CALCULATED_TRADES, INITIAL_CAPITAL } from "../fixtures.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("ingestBacktestRun (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
  });

  async function seedStrategyVersion() {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Metrics Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Metrics Test Campaign",
      brief: "Testing backtest run ingestion",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BYBIT:BTCUSDT.P"],
      allowedTimeframes: ["60"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Test Strategy" });
    const { id: strategyVersionId } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:test-definition",
      changeReason: "initial version",
    });
    return { strategyVersionId };
  }

  it("ingests trades, equity, drawdown, and metric snapshots atomically", async () => {
    const { strategyVersionId } = await seedStrategyVersion();

    const { backtestRunId, metricSnapshotIds } = await ingestBacktestRun(db, {
      strategyVersionId,
      runnerType: "local",
      runnerVersion: "1.0.0",
      datasetVersionId: "dataset-v1",
      symbolId: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      parameterSetId: "param-set-1",
      costModel: { commissionPercent: 0.05 },
      executionModel: { fillModel: "next-bar" },
      sourceHash: "sha256:test-source",
      environmentHash: "sha256:test-env",
      artefactPrefix: `runs/${strategyVersionId}`,
      initialCapital: INITIAL_CAPITAL,
      trades: HAND_CALCULATED_TRADES,
    });

    expect(metricSnapshotIds.length).toBeGreaterThan(0);

    const [run] = await db.select().from(schema.backtestRuns).where(eq(schema.backtestRuns.id, backtestRunId));
    expect(run?.status).toBe("SUCCEEDED");

    const tradeRows = await db.select().from(schema.trades).where(eq(schema.trades.backtestRunId, backtestRunId));
    expect(tradeRows).toHaveLength(HAND_CALCULATED_TRADES.length);

    const equityRows = await db.select().from(schema.equityPoints).where(eq(schema.equityPoints.backtestRunId, backtestRunId));
    expect(equityRows).toHaveLength(HAND_CALCULATED_TRADES.length + 1);

    const drawdownRows = await db.select().from(schema.drawdownPoints).where(eq(schema.drawdownPoints.backtestRunId, backtestRunId));
    expect(drawdownRows).toHaveLength(HAND_CALCULATED_TRADES.length + 1);

    const metricRows = await db.select().from(schema.metricSnapshots).where(eq(schema.metricSnapshots.scopeId, backtestRunId));
    const netProfitRow = metricRows.find((r) => r.metricName === "NET_PROFIT");
    expect(Number(netProfitRow?.value)).toBeCloseTo(16, 6);
    const profitFactorRow = metricRows.find((r) => r.metricName === "PROFIT_FACTOR");
    expect(Number(profitFactorRow?.value)).toBeCloseTo(38 / 22, 6);
  });

  it("handles an empty trade list without inserting trade/equity/drawdown rows for it, but still ingests the run", async () => {
    const { strategyVersionId } = await seedStrategyVersion();

    const { backtestRunId } = await ingestBacktestRun(db, {
      strategyVersionId,
      runnerType: "local",
      runnerVersion: "1.0.0",
      datasetVersionId: "dataset-v1",
      symbolId: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      parameterSetId: "param-set-1",
      costModel: {},
      executionModel: {},
      sourceHash: "sha256:test-source-empty",
      environmentHash: "sha256:test-env",
      artefactPrefix: `runs/${strategyVersionId}-empty`,
      initialCapital: INITIAL_CAPITAL,
      trades: [],
    });

    const tradeRows = await db.select().from(schema.trades).where(eq(schema.trades.backtestRunId, backtestRunId));
    expect(tradeRows).toHaveLength(0);
  });

  it("records a FAILED_TERMINAL run without computing equity/drawdown/metrics", async () => {
    const { strategyVersionId } = await seedStrategyVersion();

    const { backtestRunId, metricSnapshotIds } = await ingestBacktestRun(db, {
      strategyVersionId,
      runnerType: "reference-runner",
      runnerVersion: "1.0.0",
      datasetVersionId: "dataset-v1",
      symbolId: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      parameterSetId: "param-set-1",
      costModel: {},
      executionModel: {},
      sourceHash: "sha256:test-source-failed",
      environmentHash: "sha256:test-env",
      artefactPrefix: `runs/${strategyVersionId}-failed`,
      initialCapital: INITIAL_CAPITAL,
      trades: [],
      status: "FAILED_TERMINAL",
      errorCode: "INSUFFICIENT_BARS",
    });

    expect(metricSnapshotIds).toHaveLength(0);

    const [run] = await db.select().from(schema.backtestRuns).where(eq(schema.backtestRuns.id, backtestRunId));
    expect(run?.status).toBe("FAILED_TERMINAL");
    expect(run?.errorCode).toBe("INSUFFICIENT_BARS");

    const equityRows = await db.select().from(schema.equityPoints).where(eq(schema.equityPoints.backtestRunId, backtestRunId));
    expect(equityRows).toHaveLength(0);
  });
});
