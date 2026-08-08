import type { PaperOrderInput } from "./order.js";

/**
 * CLAUDE.md section 16.2: "A deployment records: fill-model version,
 * latency model, slippage model, fees..." The four `*Version` strings
 * are identity/audit fields (what gets persisted and compared for "do
 * not silently change the paper-fill model" -- spec section 7.8's
 * prohibited-behaviour list); `slippageBps`/`latencyMs`/`feeRate` are
 * the actual numeric parameters this phase's one named model uses.
 */
export interface ExecutionModel {
  fillModelVersion: string;
  latencyModelVersion: string;
  slippageModelVersion: string;
  feeModelVersion: string;
  /** Slippage applied against requestedPrice, in basis points, always in the adverse direction for the trader. */
  slippageBps: number;
  /** Simulated fixed latency between signal and fill. */
  latencyMs: number;
  /** Fee as a fraction of notional (e.g. 0.0005 = 5bps). */
  feeRate: number;
}

export const DEFAULT_EXECUTION_MODEL: ExecutionModel = {
  fillModelVersion: "default-fill-v1",
  latencyModelVersion: "default-latency-v1",
  slippageModelVersion: "default-slippage-v1",
  feeModelVersion: "default-fee-v1",
  slippageBps: 5,
  latencyMs: 250,
  feeRate: 0.0005,
};

export interface PaperFillResult {
  fillPrice: number;
  fillQuantity: number;
  feeUsd: number;
  /**
   * The absolute price distance between requestedPrice and fillPrice.
   * Named "ticks" to match PaperFillSchema's field (Phase 1), but this
   * phase has no real tick-size table for arbitrary symbols -- it's a
   * raw price-unit distance, not a literal exchange tick count (same
   * documented limitation @arf-os/backtest-sdk's README already
   * carries for its own slippage model).
   */
  slippageTicks: number;
  latencyMs: number;
}

/**
 * Deterministic given identical inputs -- no randomness, no wall-clock
 * dependence, per CLAUDE.md section 16.2's "deterministic and
 * versioned" requirement. Slippage always moves the fill price against
 * the trader (buys fill higher, sells fill lower), never in their
 * favour -- an execution model that sometimes helps the trader isn't a
 * cost model, CLAUDE.md's "realistic costs" principle applied here the
 * same way it's applied to backtests.
 */
export function simulateFill(order: PaperOrderInput, executionModel: ExecutionModel = DEFAULT_EXECUTION_MODEL): PaperFillResult {
  const adverseMultiplier = order.transactionDirection === "BUY" ? 1 + executionModel.slippageBps / 10_000 : 1 - executionModel.slippageBps / 10_000;
  const fillPrice = order.requestedPrice * adverseMultiplier;
  const notional = fillPrice * order.quantity;
  const feeUsd = notional * executionModel.feeRate;
  const slippageTicks = Math.abs(fillPrice - order.requestedPrice);

  return {
    fillPrice,
    fillQuantity: order.quantity,
    feeUsd,
    slippageTicks,
    latencyMs: executionModel.latencyMs,
  };
}
