import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { buildServer } from "../../src/server.js";
import { DevAuthProvider } from "../../src/dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;

const PERFORMANCE_SUMMARY_CSV = "Metric,Value\nNet Profit,10.00\nTotal Trades,1\n";
const MATCHING_LIST_OF_TRADES_CSV = [
  "Trade #,Type,Date/Time,Price,Contracts,Profit,Profit %,Cum. Profit,Run-up,Drawdown",
  "1,Entry Long,2024-01-15 09:30,100,1,,,,,",
  "1,Exit Long,2024-01-15 14:45,110,1,10,10.00%,10,10,0",
].join("\n");

describe.skipIf(!DATABASE_URL)("tradingview-verification routes (requires a live DATABASE_URL)", () => {
  let db: Database;
  let app: FastifyInstance;
  const orgIdsToClean: string[] = [];

  beforeAll(async () => {
    ({ db } = createDatabase(DATABASE_URL!));
    app = await buildServer({ db, authProvider: new DevAuthProvider(), corsOrigins: ["*"] });
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
  });

  async function seedMemberWithStrategy(options: { withPineRevision?: boolean; withLocalRun?: boolean } = {}) {
    const orgId = createId<"OrganisationId">();
    const userId = createId<"UserId">();
    const clerkUserId = `clerk_user_${userId}`;
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "TV Verification Route Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "member@example.com" });
    await db.insert(schema.memberships).values({ id: createId<"MembershipId">(), organisationId: orgId, userId, role: "MEMBER" });

    const campaignId = createId<"CampaignId">();
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "TV Verification Route Test Campaign",
      brief: "Testing tradingview-verification routes",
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

    if (options.withPineRevision !== false) {
      await db.insert(schema.pineRevisions).values({
        id: createId<"PineRevisionId">(),
        strategyVersionId,
        pineVersion: 1,
        sourceHash: "sha256:pine-source",
        sourceObjectKey: `pine/${strategyVersionId}/v1.pine`,
      });
    }

    if (options.withLocalRun) {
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
        entryPrice: "100.00000000",
        exitPrice: "110.00000000",
        quantity: "1.00000000",
        netPnl: "10.00000000",
        fees: "0.50000000",
        runner: "reference-runner",
      });
      await db.insert(schema.metricSnapshots).values({
        id: createId<"MetricSnapshotId">(),
        metricName: "NET_PROFIT",
        value: "10.00000000",
        unit: "USD",
        calculationVersion: "test-v1",
        scopeType: "RUN",
        scopeId: backtestRunId,
      });
    }

    return { orgId, strategyId, strategyVersionId, token: clerkUserId };
  }

  it("creates a verification, computes parity against a matching local run, and returns 201", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ withPineRevision: true, withLocalRun: true });

    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/tradingview-verifications`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { performanceSummaryCsv: PERFORMANCE_SUMMARY_CSV, listOfTradesCsv: MATCHING_LIST_OF_TRADES_CSV },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.tradingviewVerificationId).toBeTruthy();
    expect(body.parityReportId).toBeTruthy();
    expect(body.rejectionReason).toBeNull();

    const detail = await app.inject({
      method: "GET",
      url: `/v1/tradingview-verifications/${body.tradingviewVerificationId}`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
    });
    expect(detail.statusCode).toBe(200);
    const detailBody = detail.json();
    expect(detailBody.verification.status).toBe("VERIFIED");
    expect(detailBody.parityReports).toHaveLength(1);
    expect(detailBody.parityReports[0].status).toBe("PASS");
    expect(detailBody.reportUploads).toHaveLength(2);
  });

  it("returns 400 when the strategy version has no attached Pine revision", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ withPineRevision: false });

    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/tradingview-verifications`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { performanceSummaryCsv: PERFORMANCE_SUMMARY_CSV, listOfTradesCsv: MATCHING_LIST_OF_TRADES_CSV },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("NO_PINE_REVISION");
  });

  it("replays the same response for a repeated Idempotency-Key without creating a second verification", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ withPineRevision: true, withLocalRun: true });
    const idempotencyKey = crypto.randomUUID();
    const payload = { performanceSummaryCsv: PERFORMANCE_SUMMARY_CSV, listOfTradesCsv: MATCHING_LIST_OF_TRADES_CSV };

    const first = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/tradingview-verifications`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": idempotencyKey },
      payload,
    });
    const second = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/tradingview-verifications`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": idempotencyKey },
      payload,
    });

    expect(first.json().tradingviewVerificationId).toBe(second.json().tradingviewVerificationId);
    const list = await app.inject({
      method: "GET",
      url: `/v1/strategies/${strategyId}/tradingview-verifications`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
    });
    expect(list.json().items).toHaveLength(1);
  });

  it("requires an Idempotency-Key header", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ withPineRevision: true });
    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/tradingview-verifications`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
      payload: { performanceSummaryCsv: PERFORMANCE_SUMMARY_CSV, listOfTradesCsv: MATCHING_LIST_OF_TRADES_CSV },
    });
    expect(response.statusCode).toBe(400);
  });

  it("returns 404 for a verification belonging to another organisation", async () => {
    const owner = await seedMemberWithStrategy({ withPineRevision: true, withLocalRun: true });
    const other = await seedMemberWithStrategy({ withPineRevision: true });

    const created = await app.inject({
      method: "POST",
      url: `/v1/strategies/${owner.strategyId}/tradingview-verifications`,
      headers: { authorization: `Bearer ${owner.token}`, "x-organisation-id": owner.orgId, "idempotency-key": crypto.randomUUID() },
      payload: { performanceSummaryCsv: PERFORMANCE_SUMMARY_CSV, listOfTradesCsv: MATCHING_LIST_OF_TRADES_CSV },
    });
    const { tradingviewVerificationId } = created.json();

    const response = await app.inject({
      method: "GET",
      url: `/v1/tradingview-verifications/${tradingviewVerificationId}`,
      headers: { authorization: `Bearer ${other.token}`, "x-organisation-id": other.orgId },
    });
    expect(response.statusCode).toBe(404);
  });
});
