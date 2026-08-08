import { parseLocaleNumber, type NumberLocale } from "../csv.js";
import type { ParsedTrade, ParseWarning, TradeDirection } from "../types.js";

/**
 * Versioned column adapter (CLAUDE.md 15.2: "map columns through
 * versioned adapters"). If TradingView changes its List of Trades export
 * columns, a v2 adapter is added alongside this one rather than mutating
 * it -- report-type.ts tries adapters in order and this file's exact
 * required-column set is what "v1" means.
 */
export const LIST_OF_TRADES_REQUIRED_COLUMNS = [
  "Trade #",
  "Type",
  "Date/Time",
  "Price",
  "Contracts",
  "Profit",
  "Profit %",
  "Cum. Profit",
  "Run-up",
  "Drawdown",
];

export function matchesListOfTrades(headers: string[]): boolean {
  return ["Trade #", "Type", "Date/Time"].every((h) => headers.includes(h));
}

export type RawRow = Record<string, string>;

/**
 * TradingView pairs one Entry row and one Exit row per Trade #. A group
 * with only one row is a still-open position at export time (not an
 * error -- skipped with a warning, not rejected). A group with anything
 * else, or rows whose Type doesn't distinguish entry from exit, is
 * genuinely unexpected and also skipped with a warning rather than
 * guessed at (CLAUDE.md 15.2: never guess an unknown column's meaning).
 */
export function parseListOfTrades(rows: RawRow[], locale: NumberLocale): { trades: ParsedTrade[]; warnings: ParseWarning[] } {
  const warnings: ParseWarning[] = [];
  const grouped = new Map<string, RawRow[]>();

  rows.forEach((row, index) => {
    const key = row["Trade #"];
    if (!key) {
      warnings.push({ code: "MISSING_TRADE_NUMBER", message: `Row ${index} has no Trade # value; skipped.`, rowIndex: index });
      return;
    }
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  });

  const trades: ParsedTrade[] = [];
  for (const [tradeNumberRaw, group] of grouped) {
    if (group.length < 2) {
      warnings.push({ code: "INCOMPLETE_TRADE", message: `Trade #${tradeNumberRaw} has only one row (position likely still open); skipped.` });
      continue;
    }
    if (group.length > 2) {
      warnings.push({ code: "UNEXPECTED_TRADE_ROW_COUNT", message: `Trade #${tradeNumberRaw} has ${group.length} rows, expected 2 (entry + exit); skipped.` });
      continue;
    }

    const entryRow = group.find((r) => /entry/i.test(r["Type"] ?? ""));
    const exitRow = group.find((r) => /exit/i.test(r["Type"] ?? ""));
    if (!entryRow || !exitRow) {
      warnings.push({ code: "UNRECOGNISED_TRADE_ROW_TYPE", message: `Trade #${tradeNumberRaw}'s rows don't distinguish Entry from Exit; skipped.` });
      continue;
    }

    const direction: TradeDirection = /short/i.test(entryRow["Type"] ?? "") ? "SHORT" : "LONG";
    const entryPrice = parseLocaleNumber(entryRow["Price"] ?? "", locale);
    const exitPrice = parseLocaleNumber(exitRow["Price"] ?? "", locale);
    const quantity = parseLocaleNumber(entryRow["Contracts"] ?? "", locale);
    const profit = parseLocaleNumber(exitRow["Profit"] ?? "", locale);

    if (entryPrice === null || exitPrice === null || quantity === null || profit === null) {
      warnings.push({ code: "UNPARSEABLE_NUMERIC_FIELD", message: `Trade #${tradeNumberRaw} has a numeric field that could not be parsed for locale "${locale}"; skipped.` });
      continue;
    }

    trades.push({
      tradeNumber: Number(tradeNumberRaw),
      direction,
      entryTime: entryRow["Date/Time"] ?? "",
      exitTime: exitRow["Date/Time"] ?? "",
      entryPrice,
      exitPrice,
      quantity,
      profit,
      profitPercent: parseLocaleNumber(exitRow["Profit %"] ?? "", locale),
      runUp: parseLocaleNumber(exitRow["Run-up"] ?? "", locale),
      drawdown: parseLocaleNumber(exitRow["Drawdown"] ?? "", locale),
      cumulativeProfit: parseLocaleNumber(exitRow["Cum. Profit"] ?? "", locale),
    });
  }

  trades.sort((a, b) => a.tradeNumber - b.tradeNumber);
  return { trades, warnings };
}
