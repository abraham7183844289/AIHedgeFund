import { describe, expect, it } from "vitest";
import { reconstructEquity } from "../src/equity.js";
import { computeDrawdown } from "../src/drawdown.js";
import { HAND_CALCULATED_TRADES, INITIAL_CAPITAL } from "./fixtures.js";

describe("reconstructEquity", () => {
  it("produces one opening point plus one point per closed trade, in exit-time order", () => {
    const points = reconstructEquity(HAND_CALCULATED_TRADES, INITIAL_CAPITAL);
    expect(points).toHaveLength(HAND_CALCULATED_TRADES.length + 1);
    expect(points.map((p) => p.equity)).toEqual([1000, 1009, 998, 987, 1016]);
  });

  it("uses the first trade's entryTime as the opening point when no startTime is given", () => {
    const points = reconstructEquity(HAND_CALCULATED_TRADES, INITIAL_CAPITAL);
    expect(points[0]!.time).toEqual(new Date("2024-01-01T00:00:00Z"));
  });

  it("respects an explicit startTime", () => {
    const start = new Date("2023-12-25T00:00:00Z");
    const points = reconstructEquity(HAND_CALCULATED_TRADES, INITIAL_CAPITAL, start);
    expect(points[0]!.time).toEqual(start);
  });

  it("returns a single opening point for an empty trade list", () => {
    const points = reconstructEquity([], 500, new Date("2024-01-01T00:00:00Z"));
    expect(points).toEqual([{ time: new Date("2024-01-01T00:00:00Z"), equity: 500 }]);
  });
});

describe("computeDrawdown", () => {
  it("computes running-peak drawdown against the hand-calculated equity series", () => {
    const equity = reconstructEquity(HAND_CALCULATED_TRADES, INITIAL_CAPITAL);
    const drawdown = computeDrawdown(equity);

    expect(drawdown.map((d) => d.drawdown)).toEqual([0, 0, 11, 22, 0]);
    expect(drawdown[3]!.drawdownPct).toBeCloseTo(22 / 1009, 8);
  });

  it("returns drawdownPct 0 when the running peak is not positive", () => {
    const drawdown = computeDrawdown([{ time: new Date(), equity: -10 }]);
    expect(drawdown[0]!.drawdownPct).toBe(0);
  });
});
