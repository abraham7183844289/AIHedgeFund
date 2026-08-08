import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { buildServer } from "../../src/server.js";
import { DevAuthProvider } from "../../src/dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("backtest-run routes (requires a live DATABASE_URL)", () => {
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

    await db.insert(schema.organisations).values({ id: orgId, name: "Backtest Route Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "member@example.com" });
    await db.insert(schema.memberships).values({ id: createId<"MembershipId">(), organisationId: orgId, userId, role: "MEMBER" });

    const campaignId = createId<"CampaignId">();
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Backtest Route Test Campaign",
      brief: "Testing backtest-run routes",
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

  it("triggers a real backtest run and returns its id", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();

    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { fastLength: 5, slowLength: 15 },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.backtestRunId).toBeTruthy();

    const [run] = await db.select().from(schema.backtestRuns).where(eq(schema.backtestRuns.id, body.backtestRunId));
    expect(run?.status).toBe("SUCCEEDED");
  });

  it("replays the same response for a repeated Idempotency-Key without creating a second run", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();
    const idempotencyKey = crypto.randomUUID();

    const first = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": idempotencyKey },
      payload: { fastLength: 5, slowLength: 15 },
    });
    const second = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": idempotencyKey },
      payload: { fastLength: 5, slowLength: 15 },
    });

    expect(first.json().backtestRunId).toBe(second.json().backtestRunId);

    const runs = await db.select().from(schema.backtestRuns).where(eq(schema.backtestRuns.id, first.json().backtestRunId));
    expect(runs).toHaveLength(1);
  });

  it("rejects a repeated Idempotency-Key used with a different request body", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();
    const idempotencyKey = crypto.randomUUID();

    await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": idempotencyKey },
      payload: { fastLength: 5, slowLength: 15 },
    });
    const conflict = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": idempotencyKey },
      payload: { fastLength: 20, slowLength: 40 },
    });

    expect(conflict.statusCode).toBe(409);
  });

  it("lists runs for a strategy and returns full detail for a single run", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();
    await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: {},
    });

    const list = await app.inject({ method: "GET", url: `/v1/strategies/${strategyId}/backtest-runs`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(list.statusCode).toBe(200);
    const listBody = list.json();
    expect(listBody.items).toHaveLength(1);

    const detail = await app.inject({ method: "GET", url: `/v1/backtest-runs/${listBody.items[0].id}`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(detail.statusCode).toBe(200);
    const detailBody = detail.json();
    expect(detailBody.run.id).toBe(listBody.items[0].id);
    expect(Array.isArray(detailBody.trades)).toBe(true);
    expect(Array.isArray(detailBody.equityPoints)).toBe(true);
    expect(Array.isArray(detailBody.metrics)).toBe(true);
  });

  it("returns 404 for a backtest run belonging to another organisation", async () => {
    const owner = await seedMemberWithStrategy();
    const other = await seedMemberWithStrategy();

    const created = await app.inject({
      method: "POST",
      url: `/v1/strategies/${owner.strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${owner.token}`, "x-organisation-id": owner.orgId, "idempotency-key": crypto.randomUUID() },
      payload: {},
    });
    const { backtestRunId } = created.json();

    const response = await app.inject({
      method: "GET",
      url: `/v1/backtest-runs/${backtestRunId}`,
      headers: { authorization: `Bearer ${other.token}`, "x-organisation-id": other.orgId },
    });
    expect(response.statusCode).toBe(404);
  });

  it("requires an Idempotency-Key header", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy();
    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/backtest-runs`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
      payload: {},
    });
    expect(response.statusCode).toBe(400);
  });
});
