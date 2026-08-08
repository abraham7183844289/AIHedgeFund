/**
 * CLAUDE.md section 15.2: "identify report type, detect delimiter and
 * locale safely, ... reject ambiguous numeric formats ... never guess
 * an unknown column's meaning." Low-level, dependency-free CSV
 * primitives; report-type/column semantics live in report-type.ts and
 * adapters/.
 */

export type Delimiter = "," | ";" | "\t";
export type NumberLocale = "us" | "eu";

const DELIMITER_CANDIDATES: Delimiter[] = [",", ";", "\t"];

/** Splits one CSV line into fields, honouring RFC4180-style double-quoted fields (embedded delimiters, embedded newlines are NOT supported here -- rows are pre-split by newline, matching every real TradingView export sample this parser targets). "" inside a quoted field is an escaped literal quote. */
export function splitCsvLine(line: string, delimiter: Delimiter): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      fields.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields.map((f) => f.trim());
}

/**
 * Picks whichever candidate delimiter splits the header line into the
 * most columns (>1) — the safest available signal without knowing the
 * report's real column names yet. Ties break in candidate order
 * (comma preferred, since it's TradingView's default export delimiter).
 */
export function detectDelimiter(headerLine: string): Delimiter | null {
  let best: { delimiter: Delimiter; columns: number } | null = null;
  for (const candidate of DELIMITER_CANDIDATES) {
    const columns = splitCsvLine(headerLine, candidate).length;
    if (columns > 1 && (!best || columns > best.columns)) {
      best = { delimiter: candidate, columns };
    }
  }
  return best?.delimiter ?? null;
}

/** A semicolon-delimited export overwhelmingly correlates with European (comma-decimal) number formatting in practice; a comma-delimited export correlates with US (dot-decimal) formatting. Tab-delimited exports default to US formatting -- there's no equivalent correlated signal for them. */
export function inferNumberLocale(delimiter: Delimiter): NumberLocale {
  return delimiter === ";" ? "eu" : "us";
}

const US_NUMBER_PATTERN = /^-?\(?\$?\s*\d{1,3}(,\d{3})*(\.\d+)?%?\)?$|^-?\(?\$?\s*\d+(\.\d+)?%?\)?$/;
const EU_NUMBER_PATTERN = /^-?\(?€?£?\s*\d{1,3}(\.\d{3})*(,\d+)?%?\)?$|^-?\(?€?£?\s*\d+(,\d+)?%?\)?$/;

/**
 * Parses a number formatted per `locale`, returning null (never a
 * guess) when the string doesn't cleanly match that locale's pattern.
 * Handles common export presentation: currency symbols, a trailing
 * "%", and parentheses for negative values (e.g. "(123.45)" => -123.45).
 */
export function parseLocaleNumber(raw: string, locale: NumberLocale): number | null {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "-" || trimmed === "N/A") return null;

  const pattern = locale === "us" ? US_NUMBER_PATTERN : EU_NUMBER_PATTERN;
  if (!pattern.test(trimmed)) return null;

  const isParenthesised = trimmed.startsWith("(") && trimmed.endsWith(")");
  let digits = trimmed.replace(/[()$€£%\s]/g, "");
  const isNegative = digits.startsWith("-") || isParenthesised;
  digits = digits.replace(/^-/, "");

  const normalised = locale === "us" ? digits.replace(/,/g, "") : digits.replace(/\./g, "").replace(",", ".");

  const value = Number(normalised);
  if (!Number.isFinite(value)) return null;
  return isNegative ? -value : value;
}
