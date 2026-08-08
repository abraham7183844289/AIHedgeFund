import { describe, expect, it } from "vitest";
import { DEFAULT_EXECUTION_MODEL, simulateFill, type ExecutionModel } from "../src/fill.js";
import type { PaperOrderInput } from "../src/order.js";

function order(overrides: Partial<PaperOrderInput> = {}): PaperOrderInput {
  return {
    side: "LONG",
    orderType: "market",
    quantityModel: "fixed",
    quantity: 1,
    requestedPrice: 100,
    stopPrice: null,
    targetPrice: null,
    transactionDirection: "BUY",
    ...overrides,
  };
}

const roundModel: ExecutionModel = {
  fillModelVersion: "test-fill-v1",
  latencyModelVersion: "test-latency-v1",
  slippageModelVersion: "test-slippage-v1",
  feeModelVersion: "test-fee-v1",
  slippageBps: 100, // 1%
  latencyMs: 500,
  feeRate: 0.01, // 1%
};

describe("simulateFill", () => {
  it("a BUY fills at a worse (higher) price than requested, hand-calculated with round numbers", () => {
    const result = simulateFill(order({ transactionDirection: "BUY", requestedPrice: 100, quantity: 1 }), roundModel);
    expect(result.fillPrice).toBe(101); // 100 * 1.01
    expect(result.fillQuantity).toBe(1);
    expect(result.feeUsd).toBeCloseTo(1.01, 8); // 101 * 0.01
    expect(result.slippageTicks).toBe(1);
    expect(result.latencyMs).toBe(500);
  });

  it("a SELL fills at a worse (lower) price than requested, hand-calculated with round numbers", () => {
    const result = simulateFill(order({ transactionDirection: "SELL", requestedPrice: 100, quantity: 1 }), roundModel);
    expect(result.fillPrice).toBe(99); // 100 * 0.99
    expect(result.feeUsd).toBeCloseTo(0.99, 8); // 99 * 0.01
    expect(result.slippageTicks).toBe(1);
  });

  it("scales fee and slippage with quantity", () => {
    const result = simulateFill(order({ transactionDirection: "BUY", requestedPrice: 100, quantity: 3 }), roundModel);
    expect(result.fillPrice).toBe(101);
    expect(result.fillQuantity).toBe(3);
    expect(result.feeUsd).toBeCloseTo(101 * 3 * 0.01, 8);
  });

  it("uses DEFAULT_EXECUTION_MODEL when no model is given", () => {
    const result = simulateFill(order({ transactionDirection: "BUY", requestedPrice: 100, quantity: 2 }));
    expect(result.fillPrice).toBeCloseTo(100.05, 8); // 100 * (1 + 5/10000)
    expect(result.slippageTicks).toBeCloseTo(0.05, 8);
    expect(result.latencyMs).toBe(DEFAULT_EXECUTION_MODEL.latencyMs);
  });

  it("is deterministic: identical inputs always produce identical output", () => {
    const a = simulateFill(order(), roundModel);
    const b = simulateFill(order(), roundModel);
    expect(a).toEqual(b);
  });
});
