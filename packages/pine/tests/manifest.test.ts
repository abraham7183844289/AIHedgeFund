import { describe, expect, it } from "vitest";
import { exampleStrategyDefinition } from "@arf-os/contracts";
import { deriveManifestFromDefinition, examplePineManifest, PineManifestSchema } from "../src/manifest.js";

describe("PineManifestSchema", () => {
  it("accepts the example manifest", () => {
    expect(PineManifestSchema.parse(examplePineManifest)).toBeTruthy();
  });

  it("rejects a pineVersion other than 6", () => {
    expect(() => PineManifestSchema.parse({ ...examplePineManifest, pineVersion: 5 })).toThrow();
  });
});

describe("deriveManifestFromDefinition", () => {
  it("copies the cost/risk/execution fields straight from the definition, so they can never mismatch", () => {
    const manifest = deriveManifestFromDefinition(exampleStrategyDefinition, {
      title: "Test Strategy",
      shortTitle: "TST",
      initialCapital: 10000,
      currency: "USD",
      segment: { startDate: "2018-01-01T00:00:00Z", endDate: "2099-01-01T00:00:00Z" },
    });

    expect(manifest.pyramiding).toBe(exampleStrategyDefinition.execution.pyramiding);
    expect(manifest.calcOnEveryTick).toBe(exampleStrategyDefinition.execution.calcOnEveryTick);
    expect(manifest.processOrdersOnClose).toBe(exampleStrategyDefinition.execution.processOnClose);
    expect(manifest.commissionType).toBe(exampleStrategyDefinition.costs.commissionType);
    expect(manifest.commissionValue).toBe(exampleStrategyDefinition.costs.commissionValue);
    expect(manifest.slippageTicks).toBe(exampleStrategyDefinition.costs.slippageTicks);
    expect(manifest.marginLongPercent).toBe(100 / exampleStrategyDefinition.risk.leverage);
    expect(manifest.marginShortPercent).toBe(100 / exampleStrategyDefinition.risk.leverage);
    expect(PineManifestSchema.parse(manifest)).toBeTruthy();
  });
});
