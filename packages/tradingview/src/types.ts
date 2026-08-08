/**
 * These are package-internal parsed-shape types, not @arf-os/contracts
 * schemas -- same placement reasoning as @arf-os/pine's PineManifestSchema
 * (CLAUDE.md section 12 assigns manifest types to that package
 * specifically; by the same logic, parsed-report shapes belong to
 * whichever package owns TradingView ingestion, not the cross-service
 * contract layer). See README.md for why this package exists at all.
 */

export type ReportType = "LIST_OF_TRADES" | "PERFORMANCE_SUMMARY";

export interface ParseWarning {
  code: string;
  message: string;
  rowIndex?: number;
}

export type TradeDirection = "LONG" | "SHORT";

/**
 * A TradingView List of Trades export pairs one Entry row and one Exit
 * row per trade (same Trade #) -- this is the reconstructed pair, not a
 * raw row. Timestamps are preserved exactly as exported (raw string, no
 * locale/timezone normalisation attempted here -- see README's "Known
 * limitations").
 */
export interface ParsedTrade {
  tradeNumber: number;
  direction: TradeDirection;
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  profit: number;
  profitPercent: number | null;
  runUp: number | null;
  drawdown: number | null;
  cumulativeProfit: number | null;
}

export interface ParsedPerformanceSummary {
  metrics: Record<string, number | string>;
}

export interface ParseSuccess<T> {
  status: "PARSED";
  reportType: ReportType;
  data: T;
  rawRowCount: number;
  warnings: ParseWarning[];
}

export interface ParseRejection {
  status: "REJECTED";
  reportType: ReportType | "UNKNOWN";
  reason: string;
  warnings: ParseWarning[];
}

export type ParseResult<T> = ParseSuccess<T> | ParseRejection;
