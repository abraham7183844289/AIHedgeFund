import { describe, expect, it } from "vitest";
import { validateSignalAgainstManifest } from "../src/manifest.js";
import type { DeploymentManifest, IncomingSignal } from "../src/types.js";

const manifest: DeploymentManifest = {
  strategyVersionId: "v1",
  symbol: "BYBIT:BTCUSDT.P",
  timeframe: "60",
  quantityModel: "fixed",
  quantityValue: 1,
};

function signal(overrides: Partial<IncomingSignal> = {}): IncomingSignal {
  return {
    strategyVersionId: "v1",
    symbol: "BYBIT:BTCUSDT.P",
    timeframe: "60",
    eventType: "ENTRY_LONG",
    price: 100,
    stopPrice: null,
    targetPrice: null,
    ...overrides,
  };
}

describe("validateSignalAgainstManifest", () => {
  it("accepts a signal that matches the manifest exactly", () => {
    expect(validateSignalAgainstManifest(signal(), manifest)).toEqual({ status: "ACCEPTED" });
  });

  it("rejects a strategy version mismatch", () => {
    const result = validateSignalAgainstManifest(signal({ strategyVersionId: "v2" }), manifest);
    expect(result.status).toBe("REJECTED");
    expect((result as { reason: string }).reason).toContain("strategy version mismatch");
  });

  it("rejects a symbol mismatch", () => {
    const result = validateSignalAgainstManifest(signal({ symbol: "BINANCE:BTCUSDT" }), manifest);
    expect(result.status).toBe("REJECTED");
    expect((result as { reason: string }).reason).toContain("symbol mismatch");
  });

  it("rejects a timeframe mismatch", () => {
    const result = validateSignalAgainstManifest(signal({ timeframe: "15" }), manifest);
    expect(result.status).toBe("REJECTED");
    expect((result as { reason: string }).reason).toContain("timeframe mismatch");
  });
});
