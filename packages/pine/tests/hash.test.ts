import { describe, expect, it } from "vitest";
import { hashPineManifest, hashPineSource } from "../src/hash.js";
import { examplePineManifest } from "../src/manifest.js";

describe("hashPineSource", () => {
  it("is deterministic for identical input", () => {
    expect(hashPineSource("//@version=6\nstrategy(\"x\")")).toBe(hashPineSource("//@version=6\nstrategy(\"x\")"));
  });

  it("changes when a single byte changes", () => {
    expect(hashPineSource("a")).not.toBe(hashPineSource("b"));
  });

  it("is prefixed with the algorithm name", () => {
    expect(hashPineSource("a")).toMatch(/^sha256:[a-f0-9]{64}$/);
  });
});

describe("hashPineManifest", () => {
  it("is stable regardless of key insertion order", () => {
    const a = { ...examplePineManifest };
    const b = { ...examplePineManifest, segment: { ...examplePineManifest.segment } };
    // rebuild b with keys inserted in a different order
    const reordered = Object.fromEntries(Object.entries(b).reverse()) as typeof b;
    expect(hashPineManifest(a)).toBe(hashPineManifest(reordered));
  });

  it("changes when a nested field changes", () => {
    const changed = { ...examplePineManifest, segment: { ...examplePineManifest.segment, startDate: "2020-01-01T00:00:00Z" } };
    expect(hashPineManifest(examplePineManifest)).not.toBe(hashPineManifest(changed));
  });
});
