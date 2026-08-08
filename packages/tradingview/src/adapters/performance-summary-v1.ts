import { parseLocaleNumber, type NumberLocale } from "../csv.js";
import type { ParseWarning } from "../types.js";
import type { RawRow } from "./list-of-trades-v1.js";

/**
 * Versioned column adapter for the Performance Summary export,
 * simplified to a two-column (Metric, Value) shape -- documented as a
 * deliberate simplification, not extracted from a real TradingView
 * export (see README's "Known limitations": TradingView's actual
 * Overview/Performance/Trades-analysis tab layout is a wide,
 * multi-section matrix this parser doesn't attempt to replicate without
 * real sample exports to design against).
 */
export const PERFORMANCE_SUMMARY_REQUIRED_COLUMNS = ["Metric", "Value"];

export function matchesPerformanceSummary(headers: string[]): boolean {
  return headers.length === 2 && headers[0] === "Metric" && headers[1] === "Value";
}

export function parsePerformanceSummary(
  rows: RawRow[],
  locale: NumberLocale,
): { metrics: Record<string, number | string>; warnings: ParseWarning[] } {
  const warnings: ParseWarning[] = [];
  const metrics: Record<string, number | string> = {};

  rows.forEach((row, index) => {
    const name = row["Metric"];
    const rawValue = row["Value"] ?? "";
    if (!name) {
      warnings.push({ code: "MISSING_METRIC_NAME", message: `Row ${index} has no Metric name; skipped.`, rowIndex: index });
      return;
    }
    const numeric = parseLocaleNumber(rawValue, locale);
    metrics[name] = numeric !== null ? numeric : rawValue;
  });

  return { metrics, warnings };
}
