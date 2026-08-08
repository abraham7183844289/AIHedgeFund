import { detectDelimiter, inferNumberLocale, splitCsvLine } from "./csv.js";
import { identifyReportType } from "./report-type.js";
import { LIST_OF_TRADES_REQUIRED_COLUMNS, parseListOfTrades, type RawRow } from "./adapters/list-of-trades-v1.js";
import { PERFORMANCE_SUMMARY_REQUIRED_COLUMNS, parsePerformanceSummary } from "./adapters/performance-summary-v1.js";
import type { ParsedPerformanceSummary, ParsedTrade, ParseResult } from "./types.js";

/**
 * CLAUDE.md section 15.2's parser contract, end to end: identify report
 * type, detect delimiter safely, map columns through versioned adapters,
 * reject ambiguous numeric formats, preserve raw rows (the caller's
 * responsibility -- see store.ts and README), emit parser warnings,
 * never guess an unknown column's meaning.
 */
export function parseTradingViewCsv(raw: string): ParseResult<ParsedTrade[] | ParsedPerformanceSummary> {
  const lines = raw.split(/\r\n|\r|\n/).filter((line) => line.length > 0);
  if (lines.length === 0) {
    return { status: "REJECTED", reportType: "UNKNOWN", reason: "The file is empty.", warnings: [] };
  }

  const headerLine = lines[0]!;
  const delimiter = detectDelimiter(headerLine);
  if (!delimiter) {
    return { status: "REJECTED", reportType: "UNKNOWN", reason: "Could not safely detect a delimiter from the header row.", warnings: [] };
  }

  const headers = splitCsvLine(headerLine, delimiter);
  const reportType = identifyReportType(headers);
  if (reportType === "UNKNOWN") {
    return {
      status: "REJECTED",
      reportType: "UNKNOWN",
      reason: `Unrecognised report headers, no versioned adapter matches: ${headers.join(", ")}`,
      warnings: [],
    };
  }

  const requiredColumns = reportType === "LIST_OF_TRADES" ? LIST_OF_TRADES_REQUIRED_COLUMNS : PERFORMANCE_SUMMARY_REQUIRED_COLUMNS;
  const missingColumns = requiredColumns.filter((column) => !headers.includes(column));
  if (missingColumns.length > 0) {
    return {
      status: "REJECTED",
      reportType,
      reason: `Missing required column(s) for ${reportType} v1: ${missingColumns.join(", ")}`,
      warnings: [],
    };
  }

  const locale = inferNumberLocale(delimiter);
  const rows: RawRow[] = lines.slice(1).map((line) => {
    const fields = splitCsvLine(line, delimiter);
    const row: RawRow = {};
    headers.forEach((header, i) => {
      row[header] = fields[i] ?? "";
    });
    return row;
  });

  if (reportType === "LIST_OF_TRADES") {
    const { trades, warnings } = parseListOfTrades(rows, locale);
    return { status: "PARSED", reportType, data: trades, rawRowCount: rows.length, warnings };
  }

  const { metrics, warnings } = parsePerformanceSummary(rows, locale);
  return { status: "PARSED", reportType, data: { metrics }, rawRowCount: rows.length, warnings };
}
