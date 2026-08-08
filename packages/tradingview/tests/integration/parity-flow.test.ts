import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { createTradingViewVerification, runTradingViewParityCheck, getParityReportsForVerification, getReportUploadsForVerification } from "../../src/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => readFileSync(path.join(__dirname, "../fixtures", name), "utf8");
const DATABASE_URL = process.env.DATABASE_URL;

const MATCHING_LIST_OF_TRADES_CSV = [
  "Trade #,Type,Date/Time,Price,Contracts,Profit,Profit %,Cum. Profit,Run-up,Drawdown",
  "1,Entry Long,2024-01-15 09:30,100,1,,,,,",
  "1,Exit Long,2024-01-15 14:45,110,1,10,10.00%,10,10,0",
].join("\n");

const MISMATCHED_LIST_OF_TRADES_CSV = [
  "Trade #,Type,Date/Time,Price,Contracts,Profit,Profit %,Cum. Profit,Run-up,Drawdown",
  "1,Entry Long,2024-01-15 09:30,999,1,,,,,",
  "1,Exit Long,2024-01-15 14:45,110,1,10,10.00%,10,10,0",
].join("\n");

describe.skipIf(!DATABASE_URL)("runTradingViewParityCheck (requires a live DATABASE_URL)", () => {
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

    await db.insert(schema.organisations).values({ id: orgId, name: "Parity Flow Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Parity Flow Test Campaign",
      brief: "Testing the full parity check flow",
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

  async function seedLocalRun(strategyVersionId: string, entryPrice: number, exitPrice: number) {
    const backtestRunId = createId<"BacktestRunId">();
    await db.insert(schema.backtestRuns).values({
      id: backtestRunId,
      strategyVersionId,
      runnerType: "reference-runner",
      runnerVersion: "1.0.0",
      datasetVersionId: "dataset-v1",
      symbolId: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      parameterSetId: "default",
      costModel: {},
      executionModel: {},
      status: "SUCCEEDED",
      sourceHash: "sha256:source",
      environmentHash: "sha256:environment",
      artefactPrefix: `runs/${backtestRunId}`,
    });
    await db.insert(schema.trades).values({
      id: createId<"TradeId">(),
      backtestRunId,
      direction: "LONG",
      entryTime: new Date("2024-01-15T09:30:00Z"),
      exitTime: new Date("2024-01-15T14:45:00Z"),
      entryPrice: entryPrice.toFixed(8),
      exitPrice: exitPrice.toFixed(8),
      quantity: "1.00000000",
      netPnl: (exitPrice - entryPrice).toFixed(8),
      fees: "0.50000000",
      runner: "reference-runner",
    });
    await db.insert(schema.metricSnapshots).values({
      id: createId<"MetricSnapshotId">(),
      metricName: "NET_PROFIT",
      value: (exitPrice - entryPrice).toFixed(8),
      unit: "USD",
      calculationVersion: "test-v1",
      scopeType: "RUN",
      scopeId: backtestRunId,
    });
    return backtestRunId;
  }

  it("passes and marks the verification VERIFIED when the local run matches the reported trades", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    await seedLocalRun(strategyVersionId, 100, 110);
    const { id: verificationId } = await createTradingViewVerification(db, {
      strategyVersionId,
      pineHash: "sha256:pine",
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      settingsSnapshot: {},
    });

    const result = await runTradingViewParityCheck(db, {
      strategyVersionId,
      tradingviewVerificationId: verificationId,
      performanceSummaryCsv: fixture("performance-summary-us.csv"),
      listOfTradesCsv: MATCHING_LIST_OF_TRADES_CSV,
    });

    expect(result.rejectionReason).toBeNull();
    expect(result.parityReportId).not.toBeNull();

    const [report] = await getParityReportsForVerification(db, verificationId);
    expect(report?.status).toBe("PASS");
    expect(report?.closedTradeCountLocal).toBe(1);
    expect(report?.closedTradeCountReported).toBe(1);

    const [verification] = await db.select().from(schema.tradingviewVerifications).where(eq(schema.tradingviewVerifications.id, verificationId));
    expect(verification?.status).toBe("VERIFIED");

    const uploads = await getReportUploadsForVerification(db, verificationId);
    expect(uploads).toHaveLength(2);
    expect(uploads.every((u) => u.parseStatus === "PARSED")).toBe(true);
  });

  it("fails and marks the verification PARITY_FAILED when entry price diverges beyond tolerance", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    await seedLocalRun(strategyVersionId, 100, 110);
    const { id: verificationId } = await createTradingViewVerification(db, {
      strategyVersionId,
      pineHash: "sha256:pine",
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      settingsSnapshot: {},
    });

    const result = await runTradingViewParityCheck(db, {
      strategyVersionId,
      tradingviewVerificationId: verificationId,
      performanceSummaryCsv: fixture("performance-summary-us.csv"),
      listOfTradesCsv: MISMATCHED_LIST_OF_TRADES_CSV,
    });

    expect(result.parityReportId).not.toBeNull();
    const [report] = await getParityReportsForVerification(db, verificationId);
    expect(report?.status).toBe("FAIL");
    expect(report?.firstDivergence).toContain("entry price");

    const [verification] = await db.select().from(schema.tradingviewVerifications).where(eq(schema.tradingviewVerifications.id, verificationId));
    expect(verification?.status).toBe("PARITY_FAILED");
  });

  it("returns INSUFFICIENT_DATA and no comparable local evidence when no local run exists", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    const { id: verificationId } = await createTradingViewVerification(db, {
      strategyVersionId,
      pineHash: "sha256:pine",
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      settingsSnapshot: {},
    });

    await runTradingViewParityCheck(db, {
      strategyVersionId,
      tradingviewVerificationId: verificationId,
      performanceSummaryCsv: fixture("performance-summary-us.csv"),
      listOfTradesCsv: MATCHING_LIST_OF_TRADES_CSV,
    });

    const [report] = await getParityReportsForVerification(db, verificationId);
    expect(report?.status).toBe("INSUFFICIENT_DATA");
    expect(report?.closedTradeCountLocal).toBe(0);
  });

  it("records no parity report and marks the verification FAILED when the List of Trades upload is rejected", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    await seedLocalRun(strategyVersionId, 100, 110);
    const { id: verificationId } = await createTradingViewVerification(db, {
      strategyVersionId,
      pineHash: "sha256:pine",
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      settingsSnapshot: {},
    });

    const result = await runTradingViewParityCheck(db, {
      strategyVersionId,
      tradingviewVerificationId: verificationId,
      performanceSummaryCsv: fixture("performance-summary-us.csv"),
      listOfTradesCsv: "not,a,valid,tradingview,export\n1,2,3,4,5",
    });

    expect(result.parityReportId).toBeNull();
    expect(result.rejectionReason).not.toBeNull();

    const reports = await getParityReportsForVerification(db, verificationId);
    expect(reports).toHaveLength(0);

    const [verification] = await db.select().from(schema.tradingviewVerifications).where(eq(schema.tradingviewVerifications.id, verificationId));
    expect(verification?.status).toBe("FAILED");
  });
});
