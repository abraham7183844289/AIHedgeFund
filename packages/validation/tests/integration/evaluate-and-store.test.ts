import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { evaluateStrategyVersion } from "../../src/evaluate.js";
import { createValidationReport, getValidationReport, listValidationReportsForStrategyVersion } from "../../src/store.js";
import { DEFAULT_DISCOVERY_POLICY } from "../../src/policy.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("packages/validation (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];
  const userIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
    while (userIdsToClean.length > 0) {
      const id = userIdsToClean.pop()!;
      await db.delete(schema.users).where(eq(schema.users.id, id));
    }
  });

  async function seedUser() {
    const userId = createId<"UserId">();
    userIdsToClean.push(userId);
    await db.insert(schema.users).values({ id: userId, clerkUserId: `clerk_user_${userId}`, email: `${userId}@example.com` });
    return userId;
  }

  async function seedStrategyVersion() {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Validation Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Validation Test Campaign",
      brief: "Testing packages/validation",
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

  interface SeedRunOptions {
    strategyVersionId: string;
    triggeredByUserId?: string;
    closedTradeCount: number;
    maxDrawdownPct: number;
    profitFactor: number;
    netProfit: number;
    /** [netPnl, ...] one entry per trade -- must sum consistently with netProfit for the concentration check to mean anything. */
    tradeNetPnls: number[];
  }

  async function seedSucceededRun(opts: SeedRunOptions) {
    const backtestRunId = createId<"BacktestRunId">();
    await db.insert(schema.backtestRuns).values({
      id: backtestRunId,
      strategyVersionId: opts.strategyVersionId,
      runnerType: "reference-runner",
      runnerVersion: "1.0.0",
      datasetVersionId: "dataset-v1",
      symbolId: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      parameterSetId: "default",
      costModel: { commissionType: "percent", commissionValue: 0.05 },
      executionModel: { fillModel: "next-bar-open" },
      status: "SUCCEEDED",
      sourceHash: "sha256:source",
      environmentHash: "sha256:environment",
      artefactPrefix: `runs/${backtestRunId}`,
      triggeredByUserId: opts.triggeredByUserId ?? null,
    });

    await db.insert(schema.trades).values(
      opts.tradeNetPnls.map((netPnl, i) => ({
        id: createId<"TradeId">(),
        backtestRunId,
        direction: "LONG",
        entryTime: new Date(Date.UTC(2025, 0, 1 + i)),
        exitTime: new Date(Date.UTC(2025, 0, 2 + i)),
        entryPrice: "100.00000000",
        exitPrice: "101.00000000",
        quantity: "1.00000000",
        netPnl: netPnl.toFixed(8),
        runner: "reference-runner",
      })),
    );

    await db.insert(schema.metricSnapshots).values([
      {
        id: createId<"MetricSnapshotId">(),
        metricName: "CLOSED_TRADE_COUNT",
        value: String(opts.closedTradeCount),
        unit: "count",
        calculationVersion: "test-v1",
        scopeType: "RUN",
        scopeId: backtestRunId,
      },
      {
        id: createId<"MetricSnapshotId">(),
        metricName: "MAX_DRAWDOWN_PCT",
        value: opts.maxDrawdownPct.toFixed(8),
        unit: "ratio",
        calculationVersion: "test-v1",
        scopeType: "RUN",
        scopeId: backtestRunId,
      },
      {
        id: createId<"MetricSnapshotId">(),
        metricName: "PROFIT_FACTOR",
        value: opts.profitFactor.toFixed(8),
        unit: "ratio",
        calculationVersion: "test-v1",
        scopeType: "RUN",
        scopeId: backtestRunId,
      },
      {
        id: createId<"MetricSnapshotId">(),
        metricName: "NET_PROFIT",
        value: opts.netProfit.toFixed(8),
        unit: "USD",
        calculationVersion: "test-v1",
        scopeType: "RUN",
        scopeId: backtestRunId,
      },
    ]);

    return backtestRunId;
  }

  describe("evaluateStrategyVersion", () => {
    it("returns INSUFFICIENT_EVIDENCE with no evidence categories when no successful run exists", async () => {
      const { strategyVersionId } = await seedStrategyVersion();

      const evaluation = await evaluateStrategyVersion(db, strategyVersionId, DEFAULT_DISCOVERY_POLICY);

      expect(evaluation.backtestRunId).toBeNull();
      expect(evaluation.score).toBe(0);
      expect(evaluation.evidenceGrade).toBe("F");
      expect(evaluation.promotionRecommendation).toBe("INSUFFICIENT_EVIDENCE");
      expect(evaluation.hardFailures).toHaveLength(0);
    });

    it("scores a clean successful run with no parity report as D-grade REWORK_WITH_NEW_VERSION", async () => {
      const { strategyVersionId } = await seedStrategyVersion();
      await seedSucceededRun({
        strategyVersionId,
        closedTradeCount: 120,
        maxDrawdownPct: 0.15,
        profitFactor: 1.8,
        netProfit: 10_000,
        tradeNetPnls: [2_000, 2_000, 2_000, 2_000, 2_000],
      });

      const evaluation = await evaluateStrategyVersion(db, strategyVersionId, DEFAULT_DISCOVERY_POLICY);

      expect(evaluation.hardFailures).toHaveLength(0);
      expect(evaluation.softConcerns).toHaveLength(0);
      // Data integrity 10 + parity (no report) 5 + cost resilience 10 + concentration 5 = 30.
      // Five categories worth 65 points have no real data source yet and score 0 by design.
      expect(evaluation.score).toBe(30);
      expect(evaluation.evidenceGrade).toBe("D");
      expect(evaluation.promotionRecommendation).toBe("REWORK_WITH_NEW_VERSION");
      expect(evaluation.unresolvedQuestions.length).toBeGreaterThan(0);
    });

    it("raises a soft concern when max drawdown exceeds the policy limit", async () => {
      const { strategyVersionId } = await seedStrategyVersion();
      await seedSucceededRun({
        strategyVersionId,
        closedTradeCount: 120,
        maxDrawdownPct: 0.55,
        profitFactor: 1.8,
        netProfit: 10_000,
        tradeNetPnls: [2_000, 3_000, 5_000],
      });

      const evaluation = await evaluateStrategyVersion(db, strategyVersionId, DEFAULT_DISCOVERY_POLICY);

      expect(evaluation.softConcerns.some((c) => c.includes("drawdown"))).toBe(true);
    });

    it("raises a soft concern when a single trade dominates net profit", async () => {
      const { strategyVersionId } = await seedStrategyVersion();
      await seedSucceededRun({
        strategyVersionId,
        closedTradeCount: 120,
        maxDrawdownPct: 0.15,
        profitFactor: 1.8,
        netProfit: 10_000,
        tradeNetPnls: [9_500, 500],
      });

      const evaluation = await evaluateStrategyVersion(db, strategyVersionId, DEFAULT_DISCOVERY_POLICY);

      expect(evaluation.softConcerns.some((c) => c.includes("concentration") || c.includes("net profit"))).toBe(true);
    });

    it("hard-fails and recommends REJECT when the latest parity report status is FAIL", async () => {
      const { strategyVersionId } = await seedStrategyVersion();
      await seedSucceededRun({
        strategyVersionId,
        closedTradeCount: 120,
        maxDrawdownPct: 0.15,
        profitFactor: 1.8,
        netProfit: 10_000,
        tradeNetPnls: [2_000, 3_000, 5_000],
      });
      await db.insert(schema.parityReports).values({
        id: createId<"ParityReportId">(),
        strategyVersionId,
        status: "FAIL",
        toleranceVersion: "default-parity-v1",
        closedTradeCountLocal: 120,
        netProfitLocal: "10000.00000000",
      });

      const evaluation = await evaluateStrategyVersion(db, strategyVersionId, DEFAULT_DISCOVERY_POLICY);

      expect(evaluation.hardFailures.length).toBeGreaterThan(0);
      expect(evaluation.promotionRecommendation).toBe("REJECT");
      expect(evaluation.rejectionCase).toBe(evaluation.hardFailures[0]);
    });

    it("gives full parity credit when the latest parity report status is PASS", async () => {
      const { strategyVersionId } = await seedStrategyVersion();
      await seedSucceededRun({
        strategyVersionId,
        closedTradeCount: 120,
        maxDrawdownPct: 0.15,
        profitFactor: 1.8,
        netProfit: 10_000,
        tradeNetPnls: [2_000, 2_000, 2_000, 2_000, 2_000],
      });
      await db.insert(schema.parityReports).values({
        id: createId<"ParityReportId">(),
        strategyVersionId,
        status: "PASS",
        toleranceVersion: "default-parity-v1",
        closedTradeCountLocal: 120,
        netProfitLocal: "10000.00000000",
      });

      const evaluation = await evaluateStrategyVersion(db, strategyVersionId, DEFAULT_DISCOVERY_POLICY);

      expect(evaluation.hardFailures).toHaveLength(0);
      // Same as the clean case but +5 for full (rather than partial) parity credit.
      expect(evaluation.score).toBe(35);
    });
  });

  describe("createValidationReport", () => {
    it("rejects when the validator is the same user who triggered the backtest run", async () => {
      const { strategyVersionId } = await seedStrategyVersion();
      const creatorUserId = await seedUser();
      await seedSucceededRun({
        strategyVersionId,
        triggeredByUserId: creatorUserId,
        closedTradeCount: 120,
        maxDrawdownPct: 0.15,
        profitFactor: 1.8,
        netProfit: 10_000,
        tradeNetPnls: [2_000, 3_000, 5_000],
      });

      const result = await createValidationReport(db, {
        strategyVersionId,
        validatorUserId: creatorUserId,
        policy: DEFAULT_DISCOVERY_POLICY,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reasonCodes).toContain("VALIDATOR_CANNOT_BE_CREATOR");
      }
      const reports = await listValidationReportsForStrategyVersion(db, strategyVersionId);
      expect(reports).toHaveLength(0);
    });

    it("persists a validation report when the validator is independent of the creator", async () => {
      const { strategyVersionId } = await seedStrategyVersion();
      const creatorUserId = await seedUser();
      const validatorUserId = await seedUser();
      await seedSucceededRun({
        strategyVersionId,
        triggeredByUserId: creatorUserId,
        closedTradeCount: 120,
        maxDrawdownPct: 0.15,
        profitFactor: 1.8,
        netProfit: 10_000,
        tradeNetPnls: [2_000, 3_000, 5_000],
      });

      const result = await createValidationReport(db, {
        strategyVersionId,
        validatorUserId,
        policy: DEFAULT_DISCOVERY_POLICY,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error("expected ok result");

      const row = await getValidationReport(db, result.validationReportId);
      expect(row?.validatorUserId).toBe(validatorUserId);
      expect(row?.independentOfCreator).toBe(true);
      expect(row?.evidenceGrade).toBe(result.evaluation.evidenceGrade);
      expect(row?.promotionRecommendation).toBe(result.evaluation.promotionRecommendation);

      const reports = await listValidationReportsForStrategyVersion(db, strategyVersionId);
      expect(reports).toHaveLength(1);
    });

    it("persists an INSUFFICIENT_EVIDENCE report when no backtest run exists yet", async () => {
      const { strategyVersionId } = await seedStrategyVersion();
      const validatorUserId = await seedUser();

      const result = await createValidationReport(db, {
        strategyVersionId,
        validatorUserId,
        policy: DEFAULT_DISCOVERY_POLICY,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error("expected ok result");
      expect(result.evaluation.promotionRecommendation).toBe("INSUFFICIENT_EVIDENCE");
    });
  });
});
