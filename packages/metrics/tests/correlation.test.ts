import { describe, expect, it } from "vitest";
import { computeEquityCorrelation } from "../src/correlation.js";
import type { EquityPoint } from "../src/types.js";

function points(pairs: Array<[string, number]>): EquityPoint[] {
  return pairs.map(([time, equity]) => ({ time: new Date(time), equity }));
}

describe("computeEquityCorrelation", () => {
  it("returns correlation 1 for two curves whose returns move in perfect lockstep", () => {
    const a = points([
      ["2024-01-01", 100],
      ["2024-01-02", 110],
      ["2024-01-03", 121],
      ["2024-01-04", 108.9],
    ]);
    const b = points([
      ["2024-01-01", 200],
      ["2024-01-02", 220],
      ["2024-01-03", 242],
      ["2024-01-04", 217.8],
    ]);
    const result = computeEquityCorrelation(a, b);
    expect(result.status).toBe("OK");
    expect(result.correlation).toBeCloseTo(1, 5);
  });

  it("returns correlation -1 for two curves that move in exact opposition", () => {
    const a = points([
      ["2024-01-01", 100],
      ["2024-01-02", 110],
      ["2024-01-03", 99],
      ["2024-01-04", 108.9],
    ]);
    const b = points([
      ["2024-01-01", 100],
      ["2024-01-02", 90],
      ["2024-01-03", 99],
      ["2024-01-04", 89.1],
    ]);
    const result = computeEquityCorrelation(a, b);
    expect(result.status).toBe("OK");
    expect(result.correlation).toBeCloseTo(-1, 5);
  });

  it("returns INSUFFICIENT_DATA when the two series don't overlap in time", () => {
    const a = points([
      ["2024-01-01", 100],
      ["2024-01-02", 110],
    ]);
    const b = points([
      ["2024-03-01", 100],
      ["2024-03-02", 105],
    ]);
    const result = computeEquityCorrelation(a, b);
    expect(result.status).toBe("INSUFFICIENT_DATA");
    expect(result.correlation).toBeNull();
  });

  it("returns INSUFFICIENT_DATA when fewer than 3 aligned returns exist", () => {
    const a = points([
      ["2024-01-01", 100],
      ["2024-01-02", 110],
    ]);
    const b = points([
      ["2024-01-01", 200],
      ["2024-01-02", 210],
    ]);
    const result = computeEquityCorrelation(a, b);
    expect(result.status).toBe("INSUFFICIENT_DATA");
  });

  it("returns INSUFFICIENT_DATA for empty input", () => {
    expect(computeEquityCorrelation([], []).status).toBe("INSUFFICIENT_DATA");
  });

  it("holds equity constant between trades (step function) when resampling onto the merged timeline", () => {
    // b has no observation on 01-02/01-03; its value should hold at 100 (its last known value) until 01-04.
    const a = points([
      ["2024-01-01", 100],
      ["2024-01-02", 105],
      ["2024-01-03", 110],
      ["2024-01-04", 100],
    ]);
    const b = points([
      ["2024-01-01", 100],
      ["2024-01-04", 100],
    ]);
    const result = computeEquityCorrelation(a, b);
    // b's returns are all 0 except possibly the last step, so variance is 0 -> null correlation, but status is still OK since 3+ points aligned.
    expect(result.status).toBe("OK");
    expect(result.correlation).toBeNull();
  });
});
