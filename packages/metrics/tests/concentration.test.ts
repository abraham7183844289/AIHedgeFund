import { describe, expect, it } from "vitest";
import { computeConcentration } from "../src/concentration.js";

describe("computeConcentration", () => {
  it("computes share percentages that sum to 100", () => {
    const result = computeConcentration(["BTC", "BTC", "ETH", "BTC", "ETH"]);
    expect(result).toEqual([
      { key: "BTC", count: 3, sharePct: 60 },
      { key: "ETH", count: 2, sharePct: 40 },
    ]);
  });

  it("returns an empty array for no input", () => {
    expect(computeConcentration([])).toEqual([]);
  });

  it("breaks ties alphabetically for equal counts", () => {
    const result = computeConcentration(["ETH", "BTC"]);
    expect(result.map((r) => r.key)).toEqual(["BTC", "ETH"]);
  });

  it("computes 100% concentration for a single key", () => {
    expect(computeConcentration(["BTC", "BTC"])).toEqual([{ key: "BTC", count: 2, sharePct: 100 }]);
  });
});
