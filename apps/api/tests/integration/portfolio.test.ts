import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { buildServer } from "../../src/server.js";
import { DevAuthProvider } from "../../src/dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("portfolio routes (requires a live DATABASE_URL)", () => {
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

  async function seedApprovedStrategyWithEquity(orgId: string, campaignId: string, symbol: string, equityValues: number[]) {
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: `Portfolio Test Strategy ${symbol}` });
    const { id: strategyVersionId } = await createStrategyVersion(db, { strategyId, definitionHash: `sha256:${strategyId}`, changeReason: "initial" });

    await db.insert(schema.workflowTransitions).values({
      id: createId<"WorkflowTransitionId">(),
      strategyVersionId,
      fromState: "PAPER_APPROVAL_REVIEW",
      toState: "PAPER_APPROVED",
      decision: "APPROVE",
      reasonCodes: ["TEST_SEED"],
      freeTextSummary: "Seeded directly for portfolio route tests.",
      policyVersion: createId<"PolicyVersionId">(),
      actorType: "HUMAN",
      actorId: "test-judge",
      humanOverride: false,
    });

    const backtestRunId = createId<"BacktestRunId">();
    await db.insert(schema.backtestRuns).values({
      id: backtestRunId,
      strategyVersionId,
      runnerType: "reference",
      runnerVersion: "1.0.0",
      datasetVersionId: "standard-fixture-v1",
      symbolId: symbol,
      timeframe: "60",
      parameterSetId: "default",
      costModel: {},
      executionModel: {},
      status: "SUCCEEDED",
      sourceHash: `sha256:${strategyVersionId}`,
      environmentHash: "sha256:env",
      artefactPrefix: `runs/${strategyVersionId}`,
    });

    await db.insert(schema.equityPoints).values(
      equityValues.map((equity, index) => ({
        id: createId<"EquityPointId">(),
        backtestRunId,
        barTime: new Date(Date.UTC(2024, 0, index + 1)),
        equityValue: equity.toFixed(8),
      })),
    );

    return { strategyVersionId, backtestRunId };
  }

  async function seedOrgWithTwoApprovedStrategies() {
    const orgId = createId<"OrganisationId">();
    const userId = createId<"UserId">();
    const clerkUserId = `clerk_user_${userId}`;
    orgIdsToClean.push(orgId);
    await db.insert(schema.organisations).values({ id: orgId, name: "Portfolio Route Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "member@example.com" });
    await db.insert(schema.memberships).values({ id: createId<"MembershipId">(), organisationId: orgId, userId, role: "MEMBER" });

    const campaignId = createId<"CampaignId">();
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Portfolio Route Test Campaign",
      brief: "Testing portfolio routes",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BYBIT:BTCUSDT.P"],
      allowedTimeframes: ["60"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });

    // Perfectly lockstep returns (10% up, 10% up, 10% down) -- correlation should be 1.
    const a = await seedApprovedStrategyWithEquity(orgId, campaignId, "BYBIT:BTCUSDT.P", [100, 110, 121, 108.9]);
    const b = await seedApprovedStrategyWithEquity(orgId, campaignId, "BYBIT:BTCUSDT.P", [200, 220, 242, 217.8]);

    return { orgId, campaignId, token: clerkUserId, a, b };
  }

  it("lists PAPER_APPROVED strategies as portfolio candidates", async () => {
    const { orgId, token, a, b } = await seedOrgWithTwoApprovedStrategies();
    const response = await app.inject({ method: "GET", url: "/v1/portfolio/candidates", headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(response.statusCode).toBe(200);
    const ids = response.json().items.map((c: { strategyVersionId: string }) => c.strategyVersionId);
    expect(ids).toContain(a.strategyVersionId);
    expect(ids).toContain(b.strategyVersionId);
  });

  it("builds a snapshot with correlation 1 for two lockstep equity curves and full symbol concentration", async () => {
    const { orgId, token, a, b } = await seedOrgWithTwoApprovedStrategies();

    const created = await app.inject({
      method: "POST",
      url: "/v1/portfolio/snapshots",
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { name: "Test snapshot", strategyVersionIds: [a.strategyVersionId, b.strategyVersionId] },
    });
    expect(created.statusCode).toBe(201);
    const { portfolioSnapshotId } = created.json();

    const detail = await app.inject({ method: "GET", url: `/v1/portfolio/snapshots/${portfolioSnapshotId}`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(detail.statusCode).toBe(200);
    const { snapshot } = detail.json();
    expect(snapshot.correlationMatrix).toHaveLength(1);
    expect(snapshot.correlationMatrix[0].status).toBe("OK");
    expect(snapshot.correlationMatrix[0].correlation).toBeCloseTo(1, 5);
    expect(snapshot.symbolConcentration).toEqual([{ key: "BYBIT:BTCUSDT.P", count: 2, sharePct: 100 }]);
  });

  it("rejects a snapshot request for a strategy version that is not PAPER_APPROVED", async () => {
    const { orgId, campaignId, token, a } = await seedOrgWithTwoApprovedStrategies();
    const { id: draftStrategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Draft-only strategy" });
    const { id: draftVersionId } = await createStrategyVersion(db, { strategyId: draftStrategyId, definitionHash: "sha256:draft", changeReason: "no transitions yet" });

    const response = await app.inject({
      method: "POST",
      url: "/v1/portfolio/snapshots",
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { name: "Should fail", strategyVersionIds: [a.strategyVersionId, draftVersionId] },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("NOT_PAPER_APPROVED");
  });

  it("requires at least 2 strategy versions", async () => {
    const { orgId, token, a } = await seedOrgWithTwoApprovedStrategies();
    const response = await app.inject({
      method: "POST",
      url: "/v1/portfolio/snapshots",
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { name: "Too few", strategyVersionIds: [a.strategyVersionId] },
    });
    expect(response.statusCode).toBe(400);
  });

  it("returns 404 for a snapshot belonging to another organisation", async () => {
    const owner = await seedOrgWithTwoApprovedStrategies();
    const other = await seedOrgWithTwoApprovedStrategies();

    const created = await app.inject({
      method: "POST",
      url: "/v1/portfolio/snapshots",
      headers: { authorization: `Bearer ${owner.token}`, "x-organisation-id": owner.orgId, "idempotency-key": crypto.randomUUID() },
      payload: { name: "Owner snapshot", strategyVersionIds: [owner.a.strategyVersionId, owner.b.strategyVersionId] },
    });
    const { portfolioSnapshotId } = created.json();

    const response = await app.inject({
      method: "GET",
      url: `/v1/portfolio/snapshots/${portfolioSnapshotId}`,
      headers: { authorization: `Bearer ${other.token}`, "x-organisation-id": other.orgId },
    });
    expect(response.statusCode).toBe(404);
  });
});
