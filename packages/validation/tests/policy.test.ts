import { describe, expect, it } from "vitest";
import { DEFAULT_DISCOVERY_POLICY } from "../src/policy.js";

describe("DEFAULT_DISCOVERY_POLICY", () => {
  it("is a versioned, deterministic threshold set -- not inferred from a model (CLAUDE.md section 3.7)", () => {
    expect(DEFAULT_DISCOVERY_POLICY.policyVersion).toBe("default-discovery-v1");
    expect(DEFAULT_DISCOVERY_POLICY.minClosedTrades).toBeGreaterThan(0);
    expect(DEFAULT_DISCOVERY_POLICY.maxDrawdownPct).toBeGreaterThan(0);
    expect(DEFAULT_DISCOVERY_POLICY.maxDrawdownPct).toBeLessThanOrEqual(1);
    expect(DEFAULT_DISCOVERY_POLICY.maxSingleTradeProfitShare).toBeGreaterThan(0);
    expect(DEFAULT_DISCOVERY_POLICY.maxSingleTradeProfitShare).toBeLessThanOrEqual(1);
    expect(DEFAULT_DISCOVERY_POLICY.minProfitFactor).toBeGreaterThan(1);
  });
});
