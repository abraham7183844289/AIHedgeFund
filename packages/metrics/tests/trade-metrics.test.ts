import { describe, expect, it } from "vitest";
import { reconstructEquity } from "../src/equity.js";
import { computeDrawdown } from "../src/drawdown.js";
import {
  avgHoldingDuration,
  avgLoss,
  avgWin,
  closedTradeCount,
  computeAllMetrics,
  grossLoss,
  grossProfit,
  longestLosingStreak,
  maxDrawdown,
  maxDrawdownPct,
  monthlyReturnSeries,
  netProfit,
  payoffRatio,
  profitFactor,
  winRate,
} from "../src/trade-metrics.js";
import { HAND_CALCULATED_TRADES, INITIAL_CAPITAL } from "./fixtures.js";

const equity = reconstructEquity(HAND_CALCULATED_TRADES, INITIAL_CAPITAL);
const drawdown = computeDrawdown(equity);

describe("trade-metrics (hand-calculated fixture: netPnl = [9, -11, -11, 29])", () => {
  it("closedTradeCount", () => {
    expect(closedTradeCount(HAND_CALCULATED_TRADES)).toBe(4);
  });

  it("grossProfit / grossLoss / netProfit", () => {
    expect(grossProfit(HAND_CALCULATED_TRADES)).toBe(38);
    expect(grossLoss(HAND_CALCULATED_TRADES)).toBe(-22);
    expect(netProfit(HAND_CALCULATED_TRADES)).toBe(16);
  });

  it("profitFactor", () => {
    expect(profitFactor(HAND_CALCULATED_TRADES)).toBeCloseTo(38 / 22, 8);
  });

  it("profitFactor is null when there are no losing trades (undefined ratio, not infinite)", () => {
    const allWins = HAND_CALCULATED_TRADES.filter((t) => t.netPnl > 0);
    expect(profitFactor(allWins)).toBeNull();
  });

  it("winRate", () => {
    expect(winRate(HAND_CALCULATED_TRADES)).toBe(0.5);
  });

  it("winRate is 0, not null, for an empty trade list", () => {
    expect(winRate([])).toBe(0);
  });

  it("avgWin / avgLoss / payoffRatio", () => {
    expect(avgWin(HAND_CALCULATED_TRADES)).toBe(19);
    expect(avgLoss(HAND_CALCULATED_TRADES)).toBe(-11);
    expect(payoffRatio(HAND_CALCULATED_TRADES)).toBeCloseTo(19 / 11, 8);
  });

  it("avgWin is null when there are no winning trades", () => {
    const allLosses = HAND_CALCULATED_TRADES.filter((t) => t.netPnl < 0);
    expect(avgWin(allLosses)).toBeNull();
    expect(payoffRatio(allLosses)).toBeNull();
  });

  it("maxDrawdown / maxDrawdownPct", () => {
    expect(maxDrawdown(drawdown)).toBe(22);
    expect(maxDrawdownPct(drawdown)).toBeCloseTo(22 / 1009, 8);
  });

  it("longestLosingStreak (trade 2 and 3 are consecutive losses)", () => {
    expect(longestLosingStreak(HAND_CALCULATED_TRADES)).toBe(2);
  });

  it("a zero-P&L trade breaks a losing streak", () => {
    const withBreakEven = [
      ...HAND_CALCULATED_TRADES.slice(0, 2),
      { ...HAND_CALCULATED_TRADES[2]!, netPnl: 0 },
      HAND_CALCULATED_TRADES[3]!,
    ];
    expect(longestLosingStreak(withBreakEven)).toBe(1);
  });

  it("avgHoldingDuration in hours (24, 12, 120, 24 -> mean 45)", () => {
    expect(avgHoldingDuration(HAND_CALCULATED_TRADES)).toBeCloseTo(45, 8);
  });

  it("avgHoldingDuration is null for an empty trade list", () => {
    expect(avgHoldingDuration([])).toBeNull();
  });

  it("monthlyReturnSeries chains month-over-month from the opening equity", () => {
    const series = monthlyReturnSeries(equity);
    expect(series).toHaveLength(2);
    expect(series[0]).toMatchObject({ month: "2024-01" });
    expect(series[0]!.returnPct).toBeCloseTo((987 - 1000) / 1000, 8);
    expect(series[1]).toMatchObject({ month: "2024-02" });
    expect(series[1]!.returnPct).toBeCloseTo((1016 - 987) / 987, 8);
  });

  it("monthlyReturnSeries returns [] for an empty equity series", () => {
    expect(monthlyReturnSeries([])).toEqual([]);
  });

  it("computeAllMetrics returns exactly the 14 MetricNameSchema keys", () => {
    const metrics = computeAllMetrics(HAND_CALCULATED_TRADES, drawdown, equity);
    expect(Object.keys(metrics).sort()).toEqual(
      [
        "AVG_HOLDING_DURATION",
        "AVG_LOSS",
        "AVG_WIN",
        "CLOSED_TRADE_COUNT",
        "GROSS_LOSS",
        "GROSS_PROFIT",
        "LONGEST_LOSING_STREAK",
        "MAX_DRAWDOWN",
        "MAX_DRAWDOWN_PCT",
        "MONTHLY_RETURN",
        "NET_PROFIT",
        "PAYOFF_RATIO",
        "PROFIT_FACTOR",
        "WIN_RATE",
      ].sort(),
    );
    expect(metrics.NET_PROFIT).toEqual({ value: 16, unit: "currency" });
  });
});
