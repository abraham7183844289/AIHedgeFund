import { describe, expect, it } from "vitest";
import { deriveQuantity } from "../src/quantity.js";

describe("deriveQuantity", () => {
  it("fixed: returns the configured value as-is, ignoring equity and price", () => {
    expect(deriveQuantity("fixed", 2.5, 10_000, 100)).toBe(2.5);
  });

  it("cash: divides the configured USD amount by price", () => {
    // $1,000 at $200/unit -> 5 units.
    expect(deriveQuantity("cash", 1_000, 10_000, 200)).toBe(5);
  });

  it("percent_of_equity: multiplies equity by the fraction, then divides by price", () => {
    // 10% of $10,000 = $1,000; at $50/unit -> 20 units.
    expect(deriveQuantity("percent_of_equity", 0.1, 10_000, 50)).toBe(20);
  });
});
