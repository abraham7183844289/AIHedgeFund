import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { buildServer } from "../../src/server.js";
import { DevAuthProvider } from "../../src/dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("validation-report routes (requires a live DATABASE_URL)", () => {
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

  async function seedMemberWithStrategy() {
    const orgId = createId<"OrganisationId">();
    const userId = createId<"UserId">();
    const clerkUserId = `clerk_user_${userId}`;
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Validation Route Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "owner@example.com" });
    await db.insert(schema.memberships).values({ id: createId<"MembershipId">(), organisationId: orgId, userId, role: "MEMBER" });

    const campaignId = createId<"CampaignId">();
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Validation Route Test Campaign",
      brief: "Testing validation-report routes",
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

    return { orgId, strategyId, strategyVersionId, token: clerkUserId };
  }

  async function addSecondMember(orgId: string) {
    const userId = createId<"UserId">();
    const clerkUserId = `clerk_user_${userId}`;
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "second@example.com" });
    await db.insert(schema.memberships).values({ id: createId<"MembershipId">(), organisationId: orgId, userId, role: "MEMBER" });
    return { token: clerkUserId };
  }

  async function triggerBacktestRun(strategyId: string, orgId: string, token: string) {
    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: {},
    });
    expect(response.statusCode).toBe(201);
    return response.json().backtestRunId as string;
  }

  it("creates an INSUFFICIENT_EVIDENCE report when no backtest run exists yet", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();

    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/validation-reports`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: {},
    });

    expect(response.statusCode).toBe(201);
    const { validationReportId } = response.json();
    expect(validationReportId).toBeTruthy();

    const [row] = await db.select().from(schema.validationReports).where(eq(schema.validationReports.id, validationReportId));
    expect(row?.promotionRecommendation).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("rejects when the same user both triggers the backtest run and requests validation", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();
    await triggerBacktestRun(strategyId, orgId, token);

    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/validation-reports`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: {},
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().code).toBe("VALIDATOR_CANNOT_BE_CREATOR");
  });

  it("succeeds when a different organisation member validates a run they didn't trigger", async () => {
    const { orgId, strategyId, token: ownerToken } = await seedMemberWithStrategy();
    const { token: validatorToken } = await addSecondMember(orgId);
    await triggerBacktestRun(strategyId, orgId, ownerToken);

    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/validation-reports`,
      headers: { authorization: `Bearer ${validatorToken}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: {},
    });

    expect(response.statusCode).toBe(201);
    const { validationReportId } = response.json();

    const detail = await app.inject({
      method: "GET",
      url: `/v1/validation-reports/${validationReportId}`,
      headers: { authorization: `Bearer ${ownerToken}`, "x-organisation-id": orgId },
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().report.independentOfCreator).toBe(true);

    const list = await app.inject({
      method: "GET",
      url: `/v1/strategies/${strategyId}/validation-reports`,
      headers: { authorization: `Bearer ${ownerToken}`, "x-organisation-id": orgId },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().items).toHaveLength(1);
  });

  it("replays the same response for a repeated Idempotency-Key without creating a second report", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();
    const idempotencyKey = crypto.randomUUID();

    const first = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/validation-reports`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": idempotencyKey },
      payload: {},
    });
    const second = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/validation-reports`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": idempotencyKey },
      payload: {},
    });

    expect(first.json().validationReportId).toBe(second.json().validationReportId);
    const rows = await db.select().from(schema.validationReports).where(eq(schema.validationReports.id, first.json().validationReportId));
    expect(rows).toHaveLength(1);
  });

  it("requires an Idempotency-Key header", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();
    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/validation-reports`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
      payload: {},
    });
    expect(response.statusCode).toBe(400);
  });

  it("returns 404 for a validation report belonging to another organisation", async () => {
    const owner = await seedMemberWithStrategy();
    const other = await seedMemberWithStrategy();

    const created = await app.inject({
      method: "POST",
      url: `/v1/strategies/${owner.strategyId}/validation-reports`,
      headers: { authorization: `Bearer ${owner.token}`, "x-organisation-id": owner.orgId, "idempotency-key": crypto.randomUUID() },
      payload: {},
    });
    const { validationReportId } = created.json();

    const response = await app.inject({
      method: "GET",
      url: `/v1/validation-reports/${validationReportId}`,
      headers: { authorization: `Bearer ${other.token}`, "x-organisation-id": other.orgId },
    });
    expect(response.statusCode).toBe(404);
  });
});
