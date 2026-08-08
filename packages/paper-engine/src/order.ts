import { deriveQuantity } from "./quantity.js";
import type { DeploymentManifest, IncomingSignal, OpenPosition, QuantityModel } from "./types.js";

/**
 * `transactionDirection` is an internal engine concept, not part of the
 * persisted `PaperOrderSchema` (Phase 1) `side` field -- it's what
 * `simulateFill` needs to apply slippage in the adverse direction (a
 * buy fills worse at a higher price, a sell fills worse at a lower
 * price), and `side` alone doesn't carry that for a `FLAT` (closing)
 * order.
 */
export interface PaperOrderInput {
  side: "LONG" | "SHORT" | "FLAT";
  orderType: "market";
  quantityModel: QuantityModel;
  quantity: number;
  requestedPrice: number;
  stopPrice: number | null;
  targetPrice: number | null;
  transactionDirection: "BUY" | "SELL";
}

export type BuildPaperOrderResult = { status: "ACCEPTED"; order: PaperOrderInput } | { status: "REJECTED"; reason: string };

export interface BuildPaperOrderInput {
  signal: IncomingSignal;
  manifest: DeploymentManifest;
  currentEquity: number;
  /**
   * Required for EXIT_LONG/EXIT_SHORT/FLATTEN -- this package has no DB
   * access and doesn't track position state itself, so the caller
   * (apps/worker-forward) looks up the deployment's currently open
   * quantity/side from prior paper_orders and passes it in. `null`/
   * omitted for entry signals, where it's not needed.
   */
  openPosition?: OpenPosition | null;
}

/**
 * CLAUDE.md's Pine-default philosophy ("pyramiding = 0") applied to
 * paper trading too: every entry signal opens exactly one position
 * sized by the deployment's quantity model; every exit signal closes
 * the *entire* open position the caller reports, never a partial scale.
 * No netting/pyramiding/partial-close logic exists this phase.
 */
export function buildPaperOrder(input: BuildPaperOrderInput): BuildPaperOrderResult {
  const { signal, manifest, currentEquity, openPosition } = input;

  if (signal.eventType === "ENTRY_LONG" || signal.eventType === "ENTRY_SHORT") {
    const quantity = deriveQuantity(manifest.quantityModel, manifest.quantityValue, currentEquity, signal.price);
    if (quantity <= 0) {
      return { status: "REJECTED", reason: `derived a non-positive quantity (${quantity}) from quantityModel=${manifest.quantityModel}` };
    }
    return {
      status: "ACCEPTED",
      order: {
        side: signal.eventType === "ENTRY_LONG" ? "LONG" : "SHORT",
        orderType: "market",
        quantityModel: manifest.quantityModel,
        quantity,
        requestedPrice: signal.price,
        stopPrice: signal.stopPrice,
        targetPrice: signal.targetPrice,
        transactionDirection: signal.eventType === "ENTRY_LONG" ? "BUY" : "SELL",
      },
    };
  }

  // EXIT_LONG / EXIT_SHORT / FLATTEN
  if (!openPosition || openPosition.quantity <= 0) {
    return { status: "REJECTED", reason: "no open position to close" };
  }
  if (signal.eventType === "EXIT_LONG" && openPosition.side !== "LONG") {
    return { status: "REJECTED", reason: `EXIT_LONG received but the open position is ${openPosition.side}` };
  }
  if (signal.eventType === "EXIT_SHORT" && openPosition.side !== "SHORT") {
    return { status: "REJECTED", reason: `EXIT_SHORT received but the open position is ${openPosition.side}` };
  }

  return {
    status: "ACCEPTED",
    order: {
      side: "FLAT",
      orderType: "market",
      quantityModel: manifest.quantityModel,
      quantity: openPosition.quantity,
      requestedPrice: signal.price,
      stopPrice: null,
      targetPrice: null,
      transactionDirection: openPosition.side === "LONG" ? "SELL" : "BUY",
    },
  };
}
