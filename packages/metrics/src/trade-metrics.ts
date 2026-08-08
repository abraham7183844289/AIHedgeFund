import type { MetricName } from "@arf-os/contracts";
import type { ClosedTrade, DrawdownPoint } from "./types.js";

/**
 * CLAUDE_CODE_BUILD_PROMPT.md's "Independent metrics" list, one pure
 * function per metric, matching @arf-os/contracts' MetricNameSchema's 14
 * values exactly. CLAUDE.md section 14: "No silent dropping of NaN,
 * missing trades, or zero-duration periods" -- an undefined ratio (e.g.
 * profit factor with zero losing trades) returns `null` with the reason
 * implicit in which function returned it, never a guessed or infinite
 * value.
 */

export function closedTradeCount(trades: ClosedTrade[]): number {
  return trades.length;
}

export function grossProfit(trades: ClosedTrade[]): number {
  return trades.filter((t) => t.netPnl > 0).reduce((sum, t) => sum + t.netPnl, 0);
}

/** Negative or zero -- the sum of losing trades' P&L, not its absolute value. */
export function grossLoss(trades: ClosedTrade[]): number {
  return trades.filter((t) => t.netPnl < 0).reduce((sum, t) => sum + t.netPnl, 0);
}

export function netProfit(trades: ClosedTrade[]): number {
  return trades.reduce((sum, t) => sum + t.netPnl, 0);
}

/** null when there are no losing trades (an undefined ratio, not infinite). */
export function profitFactor(trades: ClosedTrade[]): number | null {
  const loss = Math.abs(grossLoss(trades));
  if (loss === 0) return null;
  return grossProfit(trades) / loss;
}

/** 0 for an empty trade list -- a documented convention (no trades means no wins, not "undefined"), distinct from profitFactor's null-on-zero-losses (that ratio is genuinely undefined; a 0/N win rate is not). */
export function winRate(trades: ClosedTrade[]): number {
  if (trades.length === 0) return 0;
  return trades.filter((t) => t.netPnl > 0).length / trades.length;
}

export function avgWin(trades: ClosedTrade[]): number | null {
  const wins = trades.filter((t) => t.netPnl > 0);
  if (wins.length === 0) return null;
  return wins.reduce((sum, t) => sum + t.netPnl, 0) / wins.length;
}

export function avgLoss(trades: ClosedTrade[]): number | null {
  const losses = trades.filter((t) => t.netPnl < 0);
  if (losses.length === 0) return null;
  return losses.reduce((sum, t) => sum + t.netPnl, 0) / losses.length;
}

/** null when there are no wins, no losses, or average loss is exactly zero (undefined ratio). */
export function payoffRatio(trades: ClosedTrade[]): number | null {
  const win = avgWin(trades);
  const loss = avgLoss(trades);
  if (win === null || loss === null || loss === 0) return null;
  return win / Math.abs(loss);
}

export function maxDrawdown(drawdownPoints: DrawdownPoint[]): number {
  return drawdownPoints.reduce((max, p) => Math.max(max, p.drawdown), 0);
}

export function maxDrawdownPct(drawdownPoints: DrawdownPoint[]): number {
  return drawdownPoints.reduce((max, p) => Math.max(max, p.drawdownPct), 0);
}

/** Consecutive losing trades in chronological (exit-time) order; a trade with netPnl === 0 breaks a streak (it's neither a win nor a loss). */
export function longestLosingStreak(trades: ClosedTrade[]): number {
  const sorted = [...trades].sort((a, b) => a.exitTime.getTime() - b.exitTime.getTime());
  let longest = 0;
  let current = 0;
  for (const trade of sorted) {
    if (trade.netPnl < 0) {
      current += 1;
      longest = Math.max(longest, current);
    } else {
      current = 0;
    }
  }
  return longest;
}

/** Average holding duration in hours. null for an empty trade list -- "where timestamps permit" (CLAUDE_CODE_BUILD_PROMPT.md); every ClosedTrade here has real Date timestamps by construction, so this only returns null on emptiness. */
export function avgHoldingDuration(trades: ClosedTrade[]): number | null {
  if (trades.length === 0) return null;
  const totalMs = trades.reduce((sum, t) => sum + (t.exitTime.getTime() - t.entryTime.getTime()), 0);
  return totalMs / trades.length / (1000 * 60 * 60);
}

export interface MonthlyReturn {
  /** "YYYY-MM" in UTC. */
  month: string;
  returnPct: number;
}

/**
 * One return figure per calendar month (UTC), computed from the
 * equity value at the start and end of each month's points within the
 * given equity series -- consecutive months chain from the prior
 * month's closing equity, so a month with no trades in it still gets a
 * 0% entry rather than being silently skipped.
 */
export function monthlyReturnSeries(equityPoints: { time: Date; equity: number }[]): MonthlyReturn[] {
  if (equityPoints.length === 0) return [];
  const sorted = [...equityPoints].sort((a, b) => a.time.getTime() - b.time.getTime());

  const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const firstMonth = monthKey(sorted[0]!.time);
  const lastMonth = monthKey(sorted[sorted.length - 1]!.time);

  const closingEquityByMonth = new Map<string, number>();
  for (const point of sorted) {
    closingEquityByMonth.set(monthKey(point.time), point.equity);
  }

  const months: string[] = [];
  let [year, month] = firstMonth.split("-").map(Number) as [number, number];
  const [endYear, endMonth] = lastMonth.split("-").map(Number) as [number, number];
  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  let openingEquity = sorted[0]!.equity;
  const series: MonthlyReturn[] = [];
  for (const key of months) {
    const closingEquity = closingEquityByMonth.get(key) ?? openingEquity;
    const returnPct = openingEquity !== 0 ? (closingEquity - openingEquity) / openingEquity : 0;
    series.push({ month: key, returnPct });
    openingEquity = closingEquity;
  }
  return series;
}

export interface MetricResult {
  value: number | null;
  unit: string;
}

/** Every metric from CLOSED_TRADE_COUNT through MONTHLY_RETURN's most recent month, keyed exactly by @arf-os/contracts' MetricNameSchema so callers can insert one metric_snapshots row per entry without a name-mapping step. MONTHLY_RETURN reports only the most recent month here; a caller wanting the full series should call monthlyReturnSeries directly (metric_snapshots is one row per (metric, scope), not an array column). */
export function computeAllMetrics(
  trades: ClosedTrade[],
  drawdownPoints: DrawdownPoint[],
  equityPoints: { time: Date; equity: number }[],
): Record<MetricName, MetricResult> {
  const series = monthlyReturnSeries(equityPoints);
  const latestMonth = series[series.length - 1] ?? null;

  return {
    CLOSED_TRADE_COUNT: { value: closedTradeCount(trades), unit: "count" },
    GROSS_PROFIT: { value: grossProfit(trades), unit: "currency" },
    GROSS_LOSS: { value: grossLoss(trades), unit: "currency" },
    NET_PROFIT: { value: netProfit(trades), unit: "currency" },
    PROFIT_FACTOR: { value: profitFactor(trades), unit: "ratio" },
    WIN_RATE: { value: winRate(trades), unit: "ratio_0_1" },
    AVG_WIN: { value: avgWin(trades), unit: "currency" },
    AVG_LOSS: { value: avgLoss(trades), unit: "currency" },
    PAYOFF_RATIO: { value: payoffRatio(trades), unit: "ratio" },
    MAX_DRAWDOWN: { value: maxDrawdown(drawdownPoints), unit: "currency" },
    MAX_DRAWDOWN_PCT: { value: maxDrawdownPct(drawdownPoints), unit: "ratio_0_1" },
    LONGEST_LOSING_STREAK: { value: longestLosingStreak(trades), unit: "count" },
    AVG_HOLDING_DURATION: { value: avgHoldingDuration(trades), unit: "hours" },
    MONTHLY_RETURN: { value: latestMonth?.returnPct ?? null, unit: "ratio_0_1" },
  };
}
