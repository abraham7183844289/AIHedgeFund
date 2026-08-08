import type { ClosedTrade } from "../src/types.js";

/**
 * Hand-calculated fixture (CLAUDE.md 14: "tests against hand-calculated
 * fixtures"). Expected values for every metric are worked out by hand in
 * the test files that use this, not derived from the implementation.
 */
export const HAND_CALCULATED_TRADES: ClosedTrade[] = [
  {
    direction: "LONG",
    entryTime: new Date("2024-01-01T00:00:00Z"),
    exitTime: new Date("2024-01-02T00:00:00Z"),
    entryPrice: 100,
    exitPrice: 110,
    quantity: 1,
    grossPnl: 10,
    fees: 1,
    netPnl: 9,
  },
  {
    direction: "SHORT",
    entryTime: new Date("2024-01-03T00:00:00Z"),
    exitTime: new Date("2024-01-03T12:00:00Z"),
    entryPrice: 200,
    exitPrice: 210,
    quantity: 1,
    grossPnl: -10,
    fees: 1,
    netPnl: -11,
  },
  {
    direction: "LONG",
    entryTime: new Date("2024-01-10T00:00:00Z"),
    exitTime: new Date("2024-01-15T00:00:00Z"),
    entryPrice: 150,
    exitPrice: 140,
    quantity: 1,
    grossPnl: -10,
    fees: 1,
    netPnl: -11,
  },
  {
    direction: "LONG",
    entryTime: new Date("2024-02-01T00:00:00Z"),
    exitTime: new Date("2024-02-02T00:00:00Z"),
    entryPrice: 100,
    exitPrice: 130,
    quantity: 1,
    grossPnl: 30,
    fees: 1,
    netPnl: 29,
  },
];

export const INITIAL_CAPITAL = 1000;
