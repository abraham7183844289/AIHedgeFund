import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { buildServer } from "../../src/server.js";
import { DevAuthProvider } from "../../src/dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("TradingView webhook route (requires a live DATABASE_URL)", () => {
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
    // outbox_events has no FK to organisations (CLAUDE.md section 9.3's outbox is a top-level queue table) -- org cleanup above doesn't touch it. Each accepted webhook call in this file publishes a forward_signal.received row, so clean those up explicitly or they leak as permanently-undispatched garbage for @arf-os/event-bus's poller to trip over in later test runs.
    await db.delete(schema.outboxEvents).where(eq(schema.outboxEvents.eventType, "forward_signal.received"));
  });

  async function seedDeployment(overrides: Partial<typeof schema.forwardDeployments.$inferInsert> = {}) {
    const orgId = createId<"OrganisationId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Webhook Test Org", clerkOrgId: `clerk_org_${orgId}` });
    const campaignId = createId<"CampaignId">();
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Webhook Test Campaign",
      brief: "Testing the TradingView webhook route",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BYBIT:BTCUSDT.P"],
      allowedTimeframes: ["60"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Webhook Test Strategy" });
    const { id: strategyVersionId } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:test-definition",
      changeReason: "initial version",
    });

    const deploymentId = createId<"ForwardDeploymentId">();
    const webhookToken = `whk_test_${deploymentId}`;
    await db.insert(schema.forwardDeployments).values({
      id: deploymentId,
      strategyVersionId,
      status: "ACTIVE",
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      webhookToken,
      alertConfigHash: "sha256:alert",
      initialCapital: "10000.00000000",
      quantityModel: "fixed",
      quantityValue: "1.00000000",
      fillModelVersion: "default-fill-v1",
      latencyModelVersion: "default-latency-v1",
      slippageModelVersion: "default-slippage-v1",
      feeModelVersion: "default-fee-v1",
      startedAt: new Date(),
      ...overrides,
    });

    return { deploymentId, strategyVersionId, webhookToken };
  }

  function signalPayload(deploymentId: string, strategyVersionId: string, overrides: Record<string, unknown> = {}) {
    return {
      schema: "arf.signal.v1",
      deploymentId,
      strategyVersionId,
      eventId: crypto.randomUUID(),
      eventType: "ENTRY_LONG",
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      barTime: new Date().toISOString(),
      sentAt: new Date().toISOString(),
      price: 100_000,
      quantityModel: "fixed",
      stopPrice: 98_000,
      targetPrice: 104_000,
      ...overrides,
    };
  }

  it("accepts a valid signal, stores it, enqueues processing, and updates lastSignalAt", async () => {
    const { deploymentId, strategyVersionId, webhookToken } = await seedDeployment();

    const response = await app.inject({
      method: "POST",
      url: `/v1/webhooks/tradingview/${webhookToken}`,
      payload: signalPayload(deploymentId, strategyVersionId),
    });

    expect(response.statusCode).toBe(202);
    const body = response.json();
    expect(body.status).toBe("accepted");
    expect(body.signalEventId).toBeTruthy();

    const [signalRow] = await db.select().from(schema.signalEvents).where(eq(schema.signalEvents.id, body.signalEventId));
    expect(signalRow?.status).toBe("RECEIVED");
    expect(signalRow?.forwardDeploymentId).toBe(deploymentId);

    const [deploymentRow] = await db.select().from(schema.forwardDeployments).where(eq(schema.forwardDeployments.id, deploymentId));
    expect(deploymentRow?.lastSignalAt).not.toBeNull();

    const outboxRows = await db.select().from(schema.outboxEvents).where(eq(schema.outboxEvents.aggregateId, body.signalEventId));
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0]?.eventType).toBe("forward_signal.received");
    expect(outboxRows[0]?.dispatched).toBe(false);
  });

  it("returns already_processed for a duplicate idempotency key without creating a second signal_events row", async () => {
    const { deploymentId, strategyVersionId, webhookToken } = await seedDeployment();
    const payload = signalPayload(deploymentId, strategyVersionId);

    const first = await app.inject({ method: "POST", url: `/v1/webhooks/tradingview/${webhookToken}`, payload });
    const second = await app.inject({ method: "POST", url: `/v1/webhooks/tradingview/${webhookToken}`, payload });

    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(200);
    expect(second.json().status).toBe("already_processed");
    expect(second.json().signalEventId).toBe(first.json().signalEventId);

    const rows = await db.select().from(schema.signalEvents).where(eq(schema.signalEvents.forwardDeploymentId, deploymentId));
    expect(rows).toHaveLength(1);
  });

  it("returns 404 for an unknown deployment token", async () => {
    const response = await app.inject({ method: "POST", url: "/v1/webhooks/tradingview/whk_does_not_exist", payload: signalPayload("x", "y") });
    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe("UNKNOWN_DEPLOYMENT_TOKEN");
  });

  it("rejects a signal when the deployment is not ACTIVE", async () => {
    const { deploymentId, strategyVersionId, webhookToken } = await seedDeployment({ status: "PAUSED" });
    const response = await app.inject({ method: "POST", url: `/v1/webhooks/tradingview/${webhookToken}`, payload: signalPayload(deploymentId, strategyVersionId) });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("DEPLOYMENT_NOT_ACTIVE");
  });

  it("rejects a signal whose symbol doesn't match the deployment manifest", async () => {
    const { deploymentId, strategyVersionId, webhookToken } = await seedDeployment();
    const response = await app.inject({
      method: "POST",
      url: `/v1/webhooks/tradingview/${webhookToken}`,
      payload: signalPayload(deploymentId, strategyVersionId, { symbol: "BINANCE:ETHUSDT" }),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("MANIFEST_MISMATCH");
  });

  it("rejects a signal whose timestamp is outside tolerance", async () => {
    const { deploymentId, strategyVersionId, webhookToken } = await seedDeployment();
    const staleSentAt = new Date(Date.now() - 60 * 60 * 1000).toISOString(); // 1 hour ago
    const response = await app.inject({
      method: "POST",
      url: `/v1/webhooks/tradingview/${webhookToken}`,
      payload: signalPayload(deploymentId, strategyVersionId, { sentAt: staleSentAt }),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("TIMESTAMP_OUT_OF_TOLERANCE");
  });

  it("rejects a payload that doesn't match the arf.signal.v1 schema", async () => {
    const { webhookToken } = await seedDeployment();
    const response = await app.inject({ method: "POST", url: `/v1/webhooks/tradingview/${webhookToken}`, payload: { not: "a valid signal" } });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("INVALID_SIGNAL_PAYLOAD");
  });

  it("rejects a payload whose deploymentId doesn't match the resolved token", async () => {
    const { strategyVersionId, webhookToken } = await seedDeployment();
    const response = await app.inject({
      method: "POST",
      url: `/v1/webhooks/tradingview/${webhookToken}`,
      payload: signalPayload(crypto.randomUUID(), strategyVersionId),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("DEPLOYMENT_ID_MISMATCH");
  });
});
