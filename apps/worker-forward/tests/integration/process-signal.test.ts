import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import { publishDomainEvent, processNextPendingEvent } from "@arf-os/event-bus";
import { processSignalReceivedEvent, type ProcessSignalPayload } from "../../src/process-signal.js";
import { getOpenPosition } from "../../src/position.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("apps/worker-forward processSignalReceivedEvent (requires a live DATABASE_URL)", () => {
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
    // outbox_events has no FK to organisations -- org cleanup above doesn't touch it. See apps/api's webhooks.test.ts for the same note.
    await db.delete(schema.outboxEvents).where(eq(schema.outboxEvents.eventType, "forward_signal.received"));
  });

  async function seedDeployment() {
    const orgId = createId<"OrganisationId">();
    orgIdsToClean.push(orgId);
    const campaignId = createId<"CampaignId">();

    await db.insert(schema.organisations).values({ id: orgId, name: "Worker Forward Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Worker Forward Test Campaign",
      brief: "Testing the forward-signal processing pipeline",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BYBIT:BTCUSDT.P"],
      allowedTimeframes: ["60"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Worker Forward Test Strategy" });
    const { id: strategyVersionId } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:test-definition",
      changeReason: "initial version",
    });

    const deploymentId = createId<"ForwardDeploymentId">();
    await db.insert(schema.forwardDeployments).values({
      id: deploymentId,
      strategyVersionId,
      status: "ACTIVE",
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      webhookToken: `whk_test_${deploymentId}`,
      alertConfigHash: "sha256:alert",
      initialCapital: "10000.00000000",
      quantityModel: "fixed",
      quantityValue: "1.00000000",
      fillModelVersion: "default-fill-v1",
      latencyModelVersion: "default-latency-v1",
      slippageModelVersion: "default-slippage-v1",
      feeModelVersion: "default-fee-v1",
      startedAt: new Date(),
    });

    return { deploymentId, strategyVersionId };
  }

  async function seedSignalEvent(deploymentId: string, strategyVersionId: string, eventType: "ENTRY_LONG" | "EXIT_LONG", price: number) {
    const signalEventId = createId<"ForwardSignalId">();
    const barTime = new Date();
    await db.insert(schema.signalEvents).values({
      id: signalEventId,
      forwardDeploymentId: deploymentId,
      eventType,
      eventId: `evt-${signalEventId}`,
      idempotencyKey: `idem-${signalEventId}`,
      rawPayload: {
        schema: "arf.signal.v1",
        deploymentId,
        strategyVersionId,
        eventId: `evt-${signalEventId}`,
        eventType,
        symbol: "BYBIT:BTCUSDT.P",
        timeframe: "60",
        barTime: barTime.toISOString(),
        sentAt: barTime.toISOString(),
        price,
        quantityModel: "fixed",
        stopPrice: null,
        targetPrice: null,
      },
      barTime,
      sentAt: barTime,
    });
    return signalEventId;
  }

  it("processes an ENTRY_LONG signal into a filled order, a fill, and an equity point that only reflects the fee (no realised P&L yet)", async () => {
    const { deploymentId, strategyVersionId } = await seedDeployment();
    const signalEventId = await seedSignalEvent(deploymentId, strategyVersionId, "ENTRY_LONG", 100);

    await processSignalReceivedEvent(db, { signalEventId, forwardDeploymentId: deploymentId });

    const [signalRow] = await db.select().from(schema.signalEvents).where(eq(schema.signalEvents.id, signalEventId));
    expect(signalRow?.status).toBe("PROCESSED");

    const orderRows = await db.select().from(schema.paperOrders).where(eq(schema.paperOrders.forwardDeploymentId, deploymentId));
    expect(orderRows).toHaveLength(1);
    expect(orderRows[0]?.side).toBe("LONG");
    expect(orderRows[0]?.status).toBe("FILLED");
    expect(Number(orderRows[0]?.quantity)).toBe(1);

    const fillRows = await db.select().from(schema.paperFills).where(eq(schema.paperFills.paperOrderId, orderRows[0]!.id));
    expect(fillRows).toHaveLength(1);
    const fillPrice = Number(fillRows[0]?.fillPrice);
    expect(fillPrice).toBeGreaterThan(100); // BUY fills worse (higher)

    const equityRows = await db.select().from(schema.forwardEquityPoints).where(eq(schema.forwardEquityPoints.forwardDeploymentId, deploymentId));
    expect(equityRows).toHaveLength(1);
    const feeUsd = Number(fillRows[0]?.feeUsd);
    expect(Number(equityRows[0]?.equityValue)).toBeCloseTo(10_000 - feeUsd, 6);

    const [deploymentRow] = await db.select().from(schema.forwardDeployments).where(eq(schema.forwardDeployments.id, deploymentId));
    expect(deploymentRow?.lastHeartbeatAt).not.toBeNull();

    const openPosition = await getOpenPosition(db, deploymentId);
    expect(openPosition).toEqual({ side: "LONG", quantity: 1, entryFillPrice: fillPrice });
  });

  it("processes an EXIT_LONG signal into a FLAT order, realising P&L and closing the position", async () => {
    const { deploymentId, strategyVersionId } = await seedDeployment();
    const entrySignal = await seedSignalEvent(deploymentId, strategyVersionId, "ENTRY_LONG", 100);
    await processSignalReceivedEvent(db, { signalEventId: entrySignal, forwardDeploymentId: deploymentId });

    const exitSignal = await seedSignalEvent(deploymentId, strategyVersionId, "EXIT_LONG", 110);
    await processSignalReceivedEvent(db, { signalEventId: exitSignal, forwardDeploymentId: deploymentId });

    const orderRows = await db.select().from(schema.paperOrders).where(eq(schema.paperOrders.forwardDeploymentId, deploymentId));
    expect(orderRows).toHaveLength(2);
    const exitOrder = orderRows.find((o) => o.side === "FLAT");
    expect(exitOrder).toBeDefined();
    expect(exitOrder?.status).toBe("FILLED");

    const openPosition = await getOpenPosition(db, deploymentId);
    expect(openPosition).toBeNull();

    const equityRows = await db.select().from(schema.forwardEquityPoints).where(eq(schema.forwardEquityPoints.forwardDeploymentId, deploymentId)).orderBy(schema.forwardEquityPoints.createdAt);
    expect(equityRows).toHaveLength(2);
    // Bought near 100, sold near 110 -- net equity should have grown despite fees.
    expect(Number(equityRows[1]?.equityValue)).toBeGreaterThan(Number(equityRows[0]?.equityValue));
  });

  it("rejects an EXIT_LONG signal when there is no open position, recording the reason without creating an order", async () => {
    const { deploymentId, strategyVersionId } = await seedDeployment();
    const signalEventId = await seedSignalEvent(deploymentId, strategyVersionId, "EXIT_LONG", 100);

    await processSignalReceivedEvent(db, { signalEventId, forwardDeploymentId: deploymentId });

    const [signalRow] = await db.select().from(schema.signalEvents).where(eq(schema.signalEvents.id, signalEventId));
    expect(signalRow?.status).toBe("REJECTED");
    expect(signalRow?.rejectionReason).toContain("no open position");

    const orderRows = await db.select().from(schema.paperOrders).where(eq(schema.paperOrders.forwardDeploymentId, deploymentId));
    expect(orderRows).toHaveLength(0);
  });

  it("end to end: publishDomainEvent + processNextPendingEvent drives the same pipeline through the real outbox", async () => {
    const { deploymentId, strategyVersionId } = await seedDeployment();
    const signalEventId = await seedSignalEvent(deploymentId, strategyVersionId, "ENTRY_LONG", 100);

    await publishDomainEvent(db, {
      eventType: "forward_signal.received",
      eventTypeVersion: "1.0.0",
      aggregateId: signalEventId,
      aggregateVersion: 1,
      correlationId: signalEventId,
      actor: { type: "SYSTEM", id: "test" },
      payload: { signalEventId, forwardDeploymentId: deploymentId },
      traceId: `trace-${signalEventId}`,
    });

    const result = await processNextPendingEvent(db, "forward_signal.received", async (event, tx) => {
      await processSignalReceivedEvent(tx, event.payload as ProcessSignalPayload);
    });

    expect(result.processed).toBe(true);
    expect(result.error).toBeUndefined();

    const [signalRow] = await db.select().from(schema.signalEvents).where(eq(schema.signalEvents.id, signalEventId));
    expect(signalRow?.status).toBe("PROCESSED");
    const orderRows = await db.select().from(schema.paperOrders).where(eq(schema.paperOrders.forwardDeploymentId, deploymentId));
    expect(orderRows).toHaveLength(1);
  });
});
