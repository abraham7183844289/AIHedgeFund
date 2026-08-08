import type { ParsedTrade } from "./types.js";

/**
 * CLAUDE.md section 13.4: "Tolerance policies are versioned." Mirrors
 * @arf-os/validation's EvidenceThresholds/policyVersion pattern -- a
 * plain, versioned data structure, never inferred.
 */
export interface ParityTolerances {
  toleranceVersion: string;
  /** Relative tolerance on entry/exit price (e.g. 0.001 = 0.1%). */
  priceTolerancePct: number;
  /** Relative tolerance on per-trade and aggregate net P&L. */
  netPnlTolerancePct: number;
}

export const DEFAULT_PARITY_TOLERANCES: ParityTolerances = {
  toleranceVersion: "default-parity-v1",
  priceTolerancePct: 0.001,
  netPnlTolerancePct: 0.01,
};

export interface LocalTradeForParity {
  direction: "LONG" | "SHORT";
  entryPrice: number;
  exitPrice: number | null;
  quantity: number;
  netPnl: number | null;
}

export interface LocalParityEvidence {
  trades: LocalTradeForParity[];
  netProfit: number | null;
  commission: number | null;
  maxDrawdownPct: number | null;
  totalReturnPct: number | null;
}

export interface ReportedParityEvidence {
  trades: ParsedTrade[];
}

export type ParityStatus = "PASS" | "FAIL" | "INSUFFICIENT_DATA";

export interface ParityComputationResult {
  status: ParityStatus;
  toleranceVersion: string;
  closedTradeCountLocal: number;
  closedTradeCountReported: number;
  netProfitLocal: number | null;
  netProfitReported: number | null;
  commissionLocal: number | null;
  commissionReported: null;
  maxDrawdownLocal: number | null;
  maxDrawdownReported: null;
  totalReturnPctLocal: number | null;
  totalReturnPctReported: null;
  firstTradeMatches: boolean | null;
  lastTradeMatches: boolean | null;
  firstDivergence: string | null;
}

function withinTolerance(local: number, reported: number, relativeTolerance: number): boolean {
  const magnitude = Math.max(Math.abs(local), Math.abs(reported), 1e-9);
  return Math.abs(local - reported) / magnitude <= relativeTolerance;
}

function tradeMatches(local: LocalTradeForParity, reported: ParsedTrade, tolerances: ParityTolerances): string | null {
  if (local.direction !== reported.direction) {
    return `direction: local=${local.direction} reported=${reported.direction}`;
  }
  if (!withinTolerance(local.entryPrice, reported.entryPrice, tolerances.priceTolerancePct)) {
    return `entry price: local=${local.entryPrice} reported=${reported.entryPrice}`;
  }
  if (local.exitPrice !== null && !withinTolerance(local.exitPrice, reported.exitPrice, tolerances.priceTolerancePct)) {
    return `exit price: local=${local.exitPrice} reported=${reported.exitPrice}`;
  }
  if (!withinTolerance(local.quantity, reported.quantity, tolerances.priceTolerancePct)) {
    return `quantity: local=${local.quantity} reported=${reported.quantity}`;
  }
  if (local.netPnl !== null && !withinTolerance(local.netPnl, reported.profit, tolerances.netPnlTolerancePct)) {
    return `net P&L: local=${local.netPnl} reported=${reported.profit}`;
  }
  return null;
}

/**
 * CLAUDE.md section 15.3: "Report the first divergence, not only
 * aggregate metric differences." Walks the spec section 13.4 comparison
 * list in order -- closed-trade count, then trade-by-trade direction,
 * entry/exit price, quantity, net P&L -- and stops at the first
 * mismatch.
 *
 * Entry/exit timestamps and commission/max-drawdown/total-return are
 * deliberately NOT compared this phase. Timestamps: @arf-os/tradingview's
 * ParsedTrade keeps them as raw, un-normalised export strings (see that
 * package's README) -- comparing them against real Dates without a
 * verified locale/timezone parser would be a guess, not a check.
 * Commission/max-drawdown/total-return: TradingView's Performance
 * Summary is parsed into an unverified `Record<string, unknown>` (no
 * real export sample exists to build a confident label-to-field
 * mapping against) -- reading a specific row by guessed label text
 * would violate this package's own "never guess an unknown column's
 * meaning" rule (CLAUDE.md section 15.2). All three stay null on the
 * reported side; local values are still recorded for future comparison
 * once a verified Performance Summary adapter exists.
 */
export function computeParity(
  local: LocalParityEvidence,
  reported: ReportedParityEvidence,
  tolerances: ParityTolerances = DEFAULT_PARITY_TOLERANCES,
): ParityComputationResult {
  const closedTradeCountLocal = local.trades.length;
  const closedTradeCountReported = reported.trades.length;
  const netProfitReported = reported.trades.length > 0 ? reported.trades.reduce((sum, t) => sum + t.profit, 0) : null;

  const base = {
    toleranceVersion: tolerances.toleranceVersion,
    closedTradeCountLocal,
    closedTradeCountReported,
    netProfitLocal: local.netProfit,
    netProfitReported,
    commissionLocal: local.commission,
    commissionReported: null,
    maxDrawdownLocal: local.maxDrawdownPct,
    maxDrawdownReported: null,
    totalReturnPctLocal: local.totalReturnPct,
    totalReturnPctReported: null,
  };

  if (closedTradeCountLocal === 0) {
    return { ...base, status: "INSUFFICIENT_DATA", firstTradeMatches: null, lastTradeMatches: null, firstDivergence: "No local closed trades to compare against." };
  }
  if (closedTradeCountReported === 0) {
    return { ...base, status: "FAIL", firstTradeMatches: null, lastTradeMatches: null, firstDivergence: "The reported List of Trades export has no closed trades." };
  }

  if (closedTradeCountLocal !== closedTradeCountReported) {
    return {
      ...base,
      status: "FAIL",
      firstTradeMatches: tradeMatches(local.trades[0]!, reported.trades[0]!, tolerances) === null,
      lastTradeMatches: null,
      firstDivergence: `closed trade count: local=${closedTradeCountLocal} reported=${closedTradeCountReported}`,
    };
  }

  let firstDivergence: string | null = null;
  for (let i = 0; i < local.trades.length; i++) {
    const mismatch = tradeMatches(local.trades[i]!, reported.trades[i]!, tolerances);
    if (mismatch) {
      firstDivergence = `trade #${i + 1} ${mismatch}`;
      break;
    }
  }

  if (
    firstDivergence === null &&
    base.netProfitLocal !== null &&
    netProfitReported !== null &&
    !withinTolerance(base.netProfitLocal, netProfitReported, tolerances.netPnlTolerancePct)
  ) {
    firstDivergence = `net profit: local=${base.netProfitLocal} reported=${netProfitReported}`;
  }

  const firstTradeMatches = tradeMatches(local.trades[0]!, reported.trades[0]!, tolerances) === null;
  const lastTradeMatches = tradeMatches(local.trades.at(-1)!, reported.trades.at(-1)!, tolerances) === null;

  return {
    ...base,
    status: firstDivergence === null ? "PASS" : "FAIL",
    firstTradeMatches,
    lastTradeMatches,
    firstDivergence,
  };
}
