import { describe, expect, it } from "vitest";
import { buildPaperOrder } from "../src/order.js";
import type { DeploymentManifest, IncomingSignal } from "../src/types.js";

const manifest: DeploymentManifest = {
  strategyVersionId: "v1",
  symbol: "BYBIT:BTCUSDT.P",
  timeframe: "60",
  quantityModel: "fixed",
  quantityValue: 2,
};

function signal(overrides: Partial<IncomingSignal> = {}): IncomingSignal {
  return {
    strategyVersionId: "v1",
    symbol: "BYBIT:BTCUSDT.P",
    timeframe: "60",
    eventType: "ENTRY_LONG",
    price: 100,
    stopPrice: 95,
    targetPrice: 110,
    ...overrides,
  };
}

describe("buildPaperOrder", () => {
  it("ENTRY_LONG opens a LONG market order sized by the manifest's quantity model, buying", () => {
    const result = buildPaperOrder({ signal: signal(), manifest, currentEquity: 10_000 });
    expect(result.status).toBe("ACCEPTED");
    if (result.status !== "ACCEPTED") throw new Error("expected ACCEPTED");
    expect(result.order).toEqual({
      side: "LONG",
      orderType: "market",
      quantityModel: "fixed",
      quantity: 2,
      requestedPrice: 100,
      stopPrice: 95,
      targetPrice: 110,
      transactionDirection: "BUY",
    });
  });

  it("ENTRY_SHORT opens a SHORT market order, selling", () => {
    const result = buildPaperOrder({ signal: signal({ eventType: "ENTRY_SHORT" }), manifest, currentEquity: 10_000 });
    expect(result.status).toBe("ACCEPTED");
    if (result.status !== "ACCEPTED") throw new Error("expected ACCEPTED");
    expect(result.order.side).toBe("SHORT");
    expect(result.order.transactionDirection).toBe("SELL");
  });

  it("rejects an entry that derives a non-positive quantity", () => {
    const zeroManifest: DeploymentManifest = { ...manifest, quantityModel: "cash", quantityValue: 0 };
    const result = buildPaperOrder({ signal: signal(), manifest: zeroManifest, currentEquity: 10_000 });
    expect(result.status).toBe("REJECTED");
    expect((result as { reason: string }).reason).toContain("non-positive quantity");
  });

  it("EXIT_LONG closes an open LONG position entirely, selling", () => {
    const result = buildPaperOrder({
      signal: signal({ eventType: "EXIT_LONG" }),
      manifest,
      currentEquity: 10_000,
      openPosition: { side: "LONG", quantity: 3 },
    });
    expect(result.status).toBe("ACCEPTED");
    if (result.status !== "ACCEPTED") throw new Error("expected ACCEPTED");
    expect(result.order.side).toBe("FLAT");
    expect(result.order.quantity).toBe(3);
    expect(result.order.transactionDirection).toBe("SELL");
    expect(result.order.stopPrice).toBeNull();
  });

  it("EXIT_SHORT closes an open SHORT position entirely, buying", () => {
    const result = buildPaperOrder({
      signal: signal({ eventType: "EXIT_SHORT" }),
      manifest,
      currentEquity: 10_000,
      openPosition: { side: "SHORT", quantity: 4 },
    });
    expect(result.status).toBe("ACCEPTED");
    if (result.status !== "ACCEPTED") throw new Error("expected ACCEPTED");
    expect(result.order.quantity).toBe(4);
    expect(result.order.transactionDirection).toBe("BUY");
  });

  it("FLATTEN closes whatever position is open, LONG or SHORT", () => {
    const closingLong = buildPaperOrder({
      signal: signal({ eventType: "FLATTEN" }),
      manifest,
      currentEquity: 10_000,
      openPosition: { side: "LONG", quantity: 1 },
    });
    expect(closingLong.status).toBe("ACCEPTED");
    if (closingLong.status !== "ACCEPTED") throw new Error("expected ACCEPTED");
    expect(closingLong.order.transactionDirection).toBe("SELL");

    const closingShort = buildPaperOrder({
      signal: signal({ eventType: "FLATTEN" }),
      manifest,
      currentEquity: 10_000,
      openPosition: { side: "SHORT", quantity: 1 },
    });
    expect(closingShort.status).toBe("ACCEPTED");
    if (closingShort.status !== "ACCEPTED") throw new Error("expected ACCEPTED");
    expect(closingShort.order.transactionDirection).toBe("BUY");
  });

  it("rejects an exit signal when there is no open position", () => {
    const result = buildPaperOrder({ signal: signal({ eventType: "EXIT_LONG" }), manifest, currentEquity: 10_000, openPosition: null });
    expect(result.status).toBe("REJECTED");
    expect((result as { reason: string }).reason).toContain("no open position");
  });

  it("rejects EXIT_LONG when the open position is actually SHORT", () => {
    const result = buildPaperOrder({
      signal: signal({ eventType: "EXIT_LONG" }),
      manifest,
      currentEquity: 10_000,
      openPosition: { side: "SHORT", quantity: 1 },
    });
    expect(result.status).toBe("REJECTED");
    expect((result as { reason: string }).reason).toContain("EXIT_LONG received but");
  });

  it("rejects EXIT_SHORT when the open position is actually LONG", () => {
    const result = buildPaperOrder({
      signal: signal({ eventType: "EXIT_SHORT" }),
      manifest,
      currentEquity: 10_000,
      openPosition: { side: "LONG", quantity: 1 },
    });
    expect(result.status).toBe("REJECTED");
    expect((result as { reason: string }).reason).toContain("EXIT_SHORT received but");
  });
});
