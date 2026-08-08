/**
 * CLAUDE.md section 14's "independent calculations" input shape. This is
 * deliberately its own canonical type, decoupled from
 * @arf-os/tradingview's `ParsedTrade` (whose `entryTime`/`exitTime` are
 * raw, un-normalised export strings -- see that package's README "Known
 * limitations"). A `ClosedTrade` here has already had its timestamps
 * resolved to real `Date`s by whichever caller produced it (a CSV
 * ingestion step, a local backtest runner, etc.) -- this package
 * computes on trustworthy inputs, it doesn't parse untrusted ones.
 */
export interface ClosedTrade {
  direction: "LONG" | "SHORT";
  entryTime: Date;
  exitTime: Date;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  grossPnl: number;
  fees: number;
  /** Net of fees: grossPnl - fees. Callers should pass a value consistent with that identity; this package trusts what it's given rather than recomputing it, since fee models vary. */
  netPnl: number;
}

export interface EquityPoint {
  time: Date;
  equity: number;
}

export interface DrawdownPoint {
  time: Date;
  drawdown: number;
  drawdownPct: number;
}

export const CALCULATION_VERSION = "1.0.0";
