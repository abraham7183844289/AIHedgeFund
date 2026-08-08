import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { ReferenceRunner } from "../../src/runners/reference-runner.js";
import { standardFixtureDataset } from "../../src/dataset.js";
import { persistBacktestResult } from "../../src/store.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("persistBacktestResult (requires a live DATABASE_URL)", () => {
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

    await db.insert(schema.organisations).values({ id: orgId, name: "Backtest SDK Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Backtest SDK Test Campaign",
      brief: "Testing backtest result persistence",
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

  it("persists a SUCCEEDED reference-runner result with real computed trades", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    const runner = new ReferenceRunner();

    const result = await runner.run({
      strategyVersionId,
      source: "fixture source",
      manifest: {},
      parameters: { fastLength: 10, slowLength: 30 },
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      datasetVersionId: "standard-fixture-v1",
      bars: standardFixtureDataset(),
      initialCapital: 10_000,
      costModel: { commissionType: "percent", commissionValue: 0.05, slippageTicks: 2 },
      executionModel: { fillModel: "next-bar-open" },
    });
    expect(result.status).toBe("SUCCEEDED");

    const { backtestRunId } = await persistBacktestResult(db, result, {
      strategyVersionId,
      symbolId: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      datasetVersionId: "standard-fixture-v1",
      parameterSetId: "default",
      artefactPrefix: `runs/${strategyVersionId}`,
      initialCapital: 10_000,
    });

    const [run] = await db.select().from(schema.backtestRuns).where(eq(schema.backtestRuns.id, backtestRunId));
    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.runnerType).toBe("reference-runner");
    expect(run?.sourceHash).toBe(result.codeHash);

    const tradeRows = await db.select().from(schema.trades).where(eq(schema.trades.backtestRunId, backtestRunId));
    expect(tradeRows).toHaveLength(result.trades.length);

    const metricRows = await db.select().from(schema.metricSnapshots).where(eq(schema.metricSnapshots.scopeId, backtestRunId));
    expect(metricRows.length).toBeGreaterThan(0);
  });

  it("persists a FAILED reference-runner result as FAILED_TERMINAL with no trades/metrics", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    const runner = new ReferenceRunner();

    const result = await runner.run({
      strategyVersionId,
      source: "fixture source",
      manifest: {},
      parameters: { fastLength: 10, slowLength: 30 },
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      datasetVersionId: "too-short",
      bars: standardFixtureDataset().slice(0, 5),
      initialCapital: 10_000,
      costModel: { commissionType: "percent", commissionValue: 0.05, slippageTicks: 2 },
      executionModel: { fillModel: "next-bar-open" },
    });
    expect(result.status).toBe("FAILED");

    const { backtestRunId, metricSnapshotIds } = await persistBacktestResult(db, result, {
      strategyVersionId,
      symbolId: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      datasetVersionId: "too-short",
      parameterSetId: "default",
      artefactPrefix: `runs/${strategyVersionId}-failed`,
      initialCapital: 10_000,
    });

    expect(metricSnapshotIds).toHaveLength(0);
    const [run] = await db.select().from(schema.backtestRuns).where(eq(schema.backtestRuns.id, backtestRunId));
    expect(run?.status).toBe("FAILED_TERMINAL");
    expect(run?.errorCode).toBe("INSUFFICIENT_BARS");
  });
});
