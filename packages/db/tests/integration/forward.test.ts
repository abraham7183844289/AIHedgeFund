import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, type Database } from "../../src/client.js";
import { organisations, campaigns, forwardDeployments, signalEvents, paperOrders, paperFills, forwardEquityPoints } from "../../src/schema/index.js";
import { createStrategy, createStrategyVersion } from "../../src/registry.js";

const DATABASE_URL = process.env.DATABASE_URL;

/**
 * Migration 0015 (packages/db/migrations/0015_forward_evidence_append_only.sql)
 * blocks UPDATE against paper_orders, paper_fills, and forward_equity_points
 * -- the same pattern already proven for audit_events, strategy_versions,
 * validation_reports, and parity_reports. signal_events is deliberately
 * NOT blocked (see README.md's "Immutability" bullet): its status
 * genuinely transitions from RECEIVED to PROCESSED/REJECTED after
 * apps/worker-forward simulates the fill.
 */
describe.skipIf(!DATABASE_URL)("forward-testing tables append-only enforcement (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(organisations).where(eq(organisations.id, id));
    }
  });

  async function seedDeployment() {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(organisations).values({ id: orgId, name: "Forward Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Forward Test Campaign",
      brief: "Testing forward-testing append-only enforcement",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BYBIT:BTCUSDT.P"],
      allowedTimeframes: ["60"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Append-Only Test Strategy" });
    const { id: strategyVersionId } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:v1",
      changeReason: "initial version",
    });

    const deploymentId = createId<"ForwardDeploymentId">();
    await db.insert(forwardDeployments).values({
      id: deploymentId,
      strategyVersionId,
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      webhookToken: `tok_${deploymentId}`,
      alertConfigHash: "sha256:alert",
      initialCapital: "10000.00000000",
      quantityModel: "fixed",
      quantityValue: "1.00000000",
      fillModelVersion: "default-fill-v1",
      latencyModelVersion: "default-latency-v1",
      slippageModelVersion: "default-slippage-v1",
      feeModelVersion: "default-fee-v1",
    });

    return { deploymentId, strategyVersionId };
  }

  it("the database itself rejects UPDATE against paper_orders and paper_fills", async () => {
    const { deploymentId, strategyVersionId } = await seedDeployment();

    const signalEventId = createId<"ForwardSignalId">();
    await db.insert(signalEvents).values({
      id: signalEventId,
      forwardDeploymentId: deploymentId,
      eventType: "ENTRY_LONG",
      eventId: "evt-1",
      idempotencyKey: `idem-${signalEventId}`,
      rawPayload: { schema: "arf.signal.v1" },
      barTime: new Date(),
      sentAt: new Date(),
    });

    const orderId = createId<"PaperOrderId">();
    await db.insert(paperOrders).values({
      id: orderId,
      forwardDeploymentId: deploymentId,
      strategyVersionId,
      signalEventId,
      side: "LONG",
      orderType: "market",
      quantityModel: "fixed",
      quantity: "1.00000000",
      requestedPrice: "100.00000000",
      status: "FILLED",
    });

    await db.execute(sql`UPDATE paper_orders SET status = 'CANCELLED' WHERE id = ${orderId}`);
    const [orderRow] = await db.select().from(paperOrders).where(eq(paperOrders.id, orderId));
    expect(orderRow?.status).toBe("FILLED");

    const fillId = createId<"PaperFillId">();
    await db.insert(paperFills).values({
      id: fillId,
      paperOrderId: orderId,
      fillPrice: "100.05000000",
      fillQuantity: "1.00000000",
      feeUsd: "0.50000000",
      slippageTicks: "1.00000000",
      latencyMs: 250,
    });

    await db.execute(sql`UPDATE paper_fills SET fee_usd = '0' WHERE id = ${fillId}`);
    const [fillRow] = await db.select().from(paperFills).where(eq(paperFills.id, fillId));
    expect(fillRow?.feeUsd).toBe("0.50000000");
  });

  it("the database itself rejects UPDATE against forward_equity_points", async () => {
    const { deploymentId } = await seedDeployment();

    const pointId = createId<"ForwardEquityPointId">();
    await db.insert(forwardEquityPoints).values({
      id: pointId,
      forwardDeploymentId: deploymentId,
      barTime: new Date(),
      equityValue: "10000.00000000",
    });

    await db.execute(sql`UPDATE forward_equity_points SET equity_value = '0' WHERE id = ${pointId}`);
    const [row] = await db.select().from(forwardEquityPoints).where(eq(forwardEquityPoints.id, pointId));
    expect(row?.equityValue).toBe("10000.00000000");
  });

  it("signal_events status IS updatable (not append-only, by design)", async () => {
    const { deploymentId } = await seedDeployment();

    const signalEventId = createId<"ForwardSignalId">();
    await db.insert(signalEvents).values({
      id: signalEventId,
      forwardDeploymentId: deploymentId,
      eventType: "ENTRY_LONG",
      eventId: "evt-2",
      idempotencyKey: `idem-${signalEventId}`,
      rawPayload: { schema: "arf.signal.v1" },
      barTime: new Date(),
      sentAt: new Date(),
    });

    await db.update(signalEvents).set({ status: "PROCESSED" }).where(eq(signalEvents.id, signalEventId));
    const [row] = await db.select().from(signalEvents).where(eq(signalEvents.id, signalEventId));
    expect(row?.status).toBe("PROCESSED");
  });
});
