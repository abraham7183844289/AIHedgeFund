import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { buildServer } from "../../src/server.js";
import { DevAuthProvider } from "../../src/dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("forward-deployment routes (requires a live DATABASE_URL)", () => {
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

  async function seedMemberWithStrategy(options: { paperApproved?: boolean } = {}) {
    const orgId = createId<"OrganisationId">();
    const userId = createId<"UserId">();
    const clerkUserId = `clerk_user_${userId}`;
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Forward Deployment Route Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "member@example.com" });
    await db.insert(schema.memberships).values({ id: createId<"MembershipId">(), organisationId: orgId, userId, role: "MEMBER" });

    const campaignId = createId<"CampaignId">();
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Forward Deployment Route Test Campaign",
      brief: "Testing forward-deployment routes",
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

    if (options.paperApproved) {
      await db.insert(schema.workflowTransitions).values({
        id: createId<"WorkflowTransitionId">(),
        strategyVersionId,
        fromState: "PAPER_APPROVAL_REVIEW",
        toState: "PAPER_APPROVED",
        decision: "APPROVE",
        reasonCodes: ["TEST_SEED"],
        freeTextSummary: "Seeded directly for forward-deployment route tests.",
        policyVersion: createId<"PolicyVersionId">(),
        actorType: "HUMAN",
        actorId: "test-judge",
        humanOverride: false,
      });
    }

    return { orgId, strategyId, strategyVersionId, token: clerkUserId };
  }

  it("creates a forward deployment for a PAPER_APPROVED strategy version and returns the full webhook token once", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ paperApproved: true });

    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/forward-deployments`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { quantityModel: "fixed", quantityValue: 1, initialCapital: 10_000 },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.forwardDeploymentId).toBeTruthy();
    expect(body.webhookToken).toMatch(/^whk_[0-9a-f]{48}$/);

    const [row] = await db.select().from(schema.forwardDeployments).where(eq(schema.forwardDeployments.id, body.forwardDeploymentId));
    expect(row?.status).toBe("ACTIVE");
    expect(row?.webhookToken).toBe(body.webhookToken);
  });

  it("returns 400 when the strategy version has not reached PAPER_APPROVED", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ paperApproved: false });

    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/forward-deployments`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { quantityModel: "fixed", quantityValue: 1, initialCapital: 10_000 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("NOT_PAPER_APPROVED");
  });

  it("masks the webhook token on GET detail and list, never returning it in full again", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ paperApproved: true });
    const created = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/forward-deployments`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { quantityModel: "fixed", quantityValue: 1, initialCapital: 10_000 },
    });
    const { forwardDeploymentId, webhookToken } = created.json();

    const detail = await app.inject({ method: "GET", url: `/v1/forward-deployments/${forwardDeploymentId}`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(detail.json().deployment.webhookToken).not.toBe(webhookToken);
    expect(detail.json().deployment.webhookToken).toContain("…");

    const list = await app.inject({ method: "GET", url: `/v1/strategies/${strategyId}/forward-deployments`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(list.json().items).toHaveLength(1);
    expect(list.json().items[0].webhookToken).not.toBe(webhookToken);
  });

  it("pauses and completes a deployment, rejecting invalid transitions", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ paperApproved: true });
    const created = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/forward-deployments`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { quantityModel: "fixed", quantityValue: 1, initialCapital: 10_000 },
    });
    const { forwardDeploymentId } = created.json();

    const paused = await app.inject({ method: "POST", url: `/v1/forward-deployments/${forwardDeploymentId}/pause`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(paused.statusCode).toBe(200);
    expect(paused.json().status).toBe("PAUSED");

    const pausedAgain = await app.inject({ method: "POST", url: `/v1/forward-deployments/${forwardDeploymentId}/pause`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(pausedAgain.statusCode).toBe(400);

    const completed = await app.inject({ method: "POST", url: `/v1/forward-deployments/${forwardDeploymentId}/complete`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(completed.statusCode).toBe(200);
    expect(completed.json().status).toBe("COMPLETED");

    const completedAgain = await app.inject({ method: "POST", url: `/v1/forward-deployments/${forwardDeploymentId}/complete`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(completedAgain.statusCode).toBe(400);
  });

  it("reports health and an empty equity series for a freshly created deployment", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ paperApproved: true });
    const created = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/forward-deployments`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId, "idempotency-key": crypto.randomUUID() },
      payload: { quantityModel: "fixed", quantityValue: 1, initialCapital: 10_000 },
    });
    const { forwardDeploymentId } = created.json();

    const health = await app.inject({ method: "GET", url: `/v1/forward-deployments/${forwardDeploymentId}/health`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(health.statusCode).toBe(200);
    expect(health.json().status).toBe("ACTIVE");
    expect(health.json().healthStatus).toBe("STALE"); // no heartbeat yet

    const equity = await app.inject({ method: "GET", url: `/v1/forward-deployments/${forwardDeploymentId}/equity`, headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId } });
    expect(equity.statusCode).toBe(200);
    expect(equity.json().items).toEqual([]);
  });

  it("returns 404 for a deployment belonging to another organisation", async () => {
    const owner = await seedMemberWithStrategy({ paperApproved: true });
    const other = await seedMemberWithStrategy({ paperApproved: true });

    const created = await app.inject({
      method: "POST",
      url: `/v1/strategies/${owner.strategyId}/forward-deployments`,
      headers: { authorization: `Bearer ${owner.token}`, "x-organisation-id": owner.orgId, "idempotency-key": crypto.randomUUID() },
      payload: { quantityModel: "fixed", quantityValue: 1, initialCapital: 10_000 },
    });
    const { forwardDeploymentId } = created.json();

    const response = await app.inject({
      method: "GET",
      url: `/v1/forward-deployments/${forwardDeploymentId}`,
      headers: { authorization: `Bearer ${other.token}`, "x-organisation-id": other.orgId },
    });
    expect(response.statusCode).toBe(404);
  });

  it("requires an Idempotency-Key header", async () => {
    const { orgId, strategyId, token } = await seedMemberWithStrategy({ paperApproved: true });
    const response = await app.inject({
      method: "POST",
      url: `/v1/strategies/${strategyId}/forward-deployments`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
      payload: { quantityModel: "fixed", quantityValue: 1, initialCapital: 10_000 },
    });
    expect(response.statusCode).toBe(400);
  });
});
