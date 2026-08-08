import { describe, expect, it } from "vitest";
import { exampleStrategyDefinition } from "@arf-os/contracts";
import { deriveManifestFromDefinition } from "../src/manifest.js";
import { generatePineBoilerplate } from "../src/templates.js";
import { hashPineSource } from "../src/hash.js";
import { lintPineSource } from "../src/lint.js";

function buildManifest() {
  return deriveManifestFromDefinition(exampleStrategyDefinition, {
    title: exampleStrategyDefinition.strategy.name,
    shortTitle: "ARF",
    initialCapital: 10000,
    currency: "USD",
    segment: { startDate: "2018-01-01T00:00:00Z", endDate: "2099-01-01T00:00:00Z" },
  });
}

describe("generatePineBoilerplate", () => {
  it("starts with the version pragma on the first line", () => {
    const manifest = buildManifest();
    const source = generatePineBoilerplate({ definition: exampleStrategyDefinition, manifest, sourceHash: "sha256:placeholder" });
    expect(source.split("\n")[0]).toBe("//@version=6");
  });

  it("embeds the strategy name and the caller-supplied source hash", () => {
    const manifest = buildManifest();
    const source = generatePineBoilerplate({ definition: exampleStrategyDefinition, manifest, sourceHash: "sha256:abc123" });
    expect(source).toContain(exampleStrategyDefinition.strategy.name);
    expect(source).toContain("sha256:abc123");
  });

  it("produces source that passes lint with zero hard errors", () => {
    // The embedded sourceHash is a caller-supplied identity string, not a
    // hash of the source's own bytes (that would be self-referential and
    // impossible) -- store.ts's createPineRevision computes the real
    // hashPineSource(source) separately and persists it as the pointer's
    // identity; here the same placeholder is used for generation and for
    // the lint's MISSING_SOURCE_IDENTITY check, which only confirms the
    // declared identity string appears in the source, not that it's a
    // true self-hash.
    const manifest = buildManifest();
    const sourceHash = hashPineSource(`${exampleStrategyDefinition.strategy.name}-v1`);
    const source = generatePineBoilerplate({ definition: exampleStrategyDefinition, manifest, sourceHash });

    const result = lintPineSource(source, manifest, { sourceHash });
    expect(result.errors).toEqual([]);
  });

  it("omits a direction's entry block when the definition does not allow it", () => {
    const manifest = buildManifest();
    const longOnly = {
      ...exampleStrategyDefinition,
      strategy: { ...exampleStrategyDefinition.strategy, directions: ["long"] as Array<"long" | "short"> },
    };
    const source = generatePineBoilerplate({ definition: longOnly, manifest, sourceHash: "sha256:x" });
    expect(source).toContain('strategy.entry("Long"');
    expect(source).not.toContain('strategy.entry("Short"');
  });
});
