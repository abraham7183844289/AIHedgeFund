import { eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import { createId, type ForwardSignal } from "@arf-os/contracts";
import { buildPaperOrder, simulateFill, DEFAULT_EXECUTION_MODEL, type ExecutionModel } from "@arf-os/paper-engine";
import { getCurrentEquity, getOpenPosition } from "./position.js";

export interface ProcessSignalPayload {
  signalEventId: string;
  forwardDeploymentId: string;
}

/**
 * The outbox event handler for `forward_signal.received` (CLAUDE.md
 * section 27 item 15's async paper-logic step -- the webhook route
 * only validates and enqueues, this is where the actual
 * @arf-os/paper-engine simulation happens). Runs inside
 * @arf-os/event-bus's `processNextPendingEvent` transaction, so `db`
 * here is that transaction handle: everything this function writes
 * commits or rolls back together with the outbox event's dispatched
 * flag.
 *
 * Manifest validation already happened synchronously in the webhook
 * route (CLAUDE.md section 13.6) -- this function trusts the stored
 * `signal_events.raw_payload`, since it was already Zod-validated and
 * manifest-checked before that row was ever written.
 */
export async function processSignalReceivedEvent(db: Database, payload: ProcessSignalPayload): Promise<void> {
  const [signalEvent] = await db.select().from(schema.signalEvents).where(eq(schema.signalEvents.id, payload.signalEventId)).limit(1);
  if (!signalEvent) throw new Error(`signal_events row ${payload.signalEventId} not found`);

  const [deployment] = await db.select().from(schema.forwardDeployments).where(eq(schema.forwardDeployments.id, payload.forwardDeploymentId)).limit(1);
  if (!deployment) throw new Error(`forward_deployments row ${payload.forwardDeploymentId} not found`);

  const signal = signalEvent.rawPayload as ForwardSignal;
  const openPosition = await getOpenPosition(db, deployment.id);
  const currentEquity = await getCurrentEquity(db, deployment.id, Number(deployment.initialCapital));

  const orderResult = buildPaperOrder({
    signal: {
      strategyVersionId: signal.strategyVersionId,
      symbol: signal.symbol,
      timeframe: signal.timeframe,
      eventType: signal.eventType,
      price: signal.price,
      stopPrice: signal.stopPrice,
      targetPrice: signal.targetPrice,
    },
    manifest: {
      strategyVersionId: deployment.strategyVersionId,
      symbol: deployment.symbol,
      timeframe: deployment.timeframe,
      quantityModel: deployment.quantityModel,
      quantityValue: Number(deployment.quantityValue),
    },
    currentEquity,
    openPosition,
  });

  if (orderResult.status === "REJECTED") {
    await db.update(schema.signalEvents).set({ status: "REJECTED", rejectionReason: orderResult.reason }).where(eq(schema.signalEvents.id, signalEvent.id));
    await db.update(schema.forwardDeployments).set({ lastHeartbeatAt: new Date(), updatedAt: new Date() }).where(eq(schema.forwardDeployments.id, deployment.id));
    return;
  }

  const orderId = createId<"PaperOrderId">();
  await db.insert(schema.paperOrders).values({
    id: orderId,
    forwardDeploymentId: deployment.id,
    strategyVersionId: deployment.strategyVersionId,
    signalEventId: signalEvent.id,
    side: orderResult.order.side,
    orderType: orderResult.order.orderType,
    quantityModel: orderResult.order.quantityModel,
    quantity: orderResult.order.quantity.toFixed(8),
    requestedPrice: orderResult.order.requestedPrice.toFixed(8),
    stopPrice: orderResult.order.stopPrice === null ? null : orderResult.order.stopPrice.toFixed(8),
    targetPrice: orderResult.order.targetPrice === null ? null : orderResult.order.targetPrice.toFixed(8),
    status: "FILLED",
  });

  const executionModel: ExecutionModel = {
    fillModelVersion: deployment.fillModelVersion,
    latencyModelVersion: deployment.latencyModelVersion,
    slippageModelVersion: deployment.slippageModelVersion,
    feeModelVersion: deployment.feeModelVersion,
    slippageBps: DEFAULT_EXECUTION_MODEL.slippageBps,
    latencyMs: DEFAULT_EXECUTION_MODEL.latencyMs,
    feeRate: DEFAULT_EXECUTION_MODEL.feeRate,
  };
  const fill = simulateFill(orderResult.order, executionModel);

  await db.insert(schema.paperFills).values({
    id: createId<"PaperFillId">(),
    paperOrderId: orderId,
    fillPrice: fill.fillPrice.toFixed(8),
    fillQuantity: fill.fillQuantity.toFixed(8),
    feeUsd: fill.feeUsd.toFixed(8),
    slippageTicks: fill.slippageTicks.toFixed(8),
    latencyMs: fill.latencyMs,
  });

  // Cash-basis equity: an entry costs its fee with no realised P&L yet (the position is still open); an exit realises (fillPrice - entryFillPrice) * quantity * direction, minus its own fee.
  let realizedPnl = 0;
  if (orderResult.order.side === "FLAT" && openPosition) {
    const direction = openPosition.side === "LONG" ? 1 : -1;
    realizedPnl = (fill.fillPrice - openPosition.entryFillPrice) * fill.fillQuantity * direction;
  }
  const newEquity = currentEquity + realizedPnl - fill.feeUsd;

  await db.insert(schema.forwardEquityPoints).values({
    id: createId<"ForwardEquityPointId">(),
    forwardDeploymentId: deployment.id,
    barTime: signalEvent.barTime,
    equityValue: newEquity.toFixed(8),
  });

  await db.update(schema.signalEvents).set({ status: "PROCESSED" }).where(eq(schema.signalEvents.id, signalEvent.id));
  await db.update(schema.forwardDeployments).set({ lastHeartbeatAt: new Date(), updatedAt: new Date() }).where(eq(schema.forwardDeployments.id, deployment.id));
}
