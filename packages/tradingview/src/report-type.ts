import { matchesListOfTrades } from "./adapters/list-of-trades-v1.js";
import { matchesPerformanceSummary } from "./adapters/performance-summary-v1.js";
import type { ReportType } from "./types.js";

/** CLAUDE.md 15.2: "identify report type" -- tries each adapter's header signature in turn. Never guesses; an unrecognised header set is UNKNOWN, handled by parse.ts as a rejection. */
export function identifyReportType(headers: string[]): ReportType | "UNKNOWN" {
  if (matchesListOfTrades(headers)) return "LIST_OF_TRADES";
  if (matchesPerformanceSummary(headers)) return "PERFORMANCE_SUMMARY";
  return "UNKNOWN";
}
