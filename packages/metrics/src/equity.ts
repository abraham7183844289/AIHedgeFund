import type { ClosedTrade, EquityPoint } from "./types.js";

/**
 * CLAUDE_CODE_BUILD_PROMPT.md's "Equity reconstruction": "Reconstruct
 * equity from the parsed trade ledger using the declared initial
 * capital and costs."
 *
 * Scope decision: this produces a trade-close-time series (one point
 * per closed trade, marked at its exit time), not a bar-by-bar
 * mark-to-market curve. A true intrabar curve needs open-position
 * marking against OHLC bar data, which a CSV trade ledger alone doesn't
 * provide -- reconstructing that would require a separate price feed,
 * out of scope for this phase. This is documented explicitly rather
 * than silently approximated (CLAUDE.md 14: no silent dropping/guessing).
 */
export function reconstructEquity(trades: ClosedTrade[], initialCapital: number, startTime?: Date): EquityPoint[] {
  const sorted = [...trades].sort((a, b) => a.exitTime.getTime() - b.exitTime.getTime());
  const openingTime = startTime ?? sorted[0]?.entryTime ?? new Date(0);

  const points: EquityPoint[] = [{ time: openingTime, equity: initialCapital }];
  let equity = initialCapital;
  for (const trade of sorted) {
    equity += trade.netPnl;
    points.push({ time: trade.exitTime, equity });
  }
  return points;
}
