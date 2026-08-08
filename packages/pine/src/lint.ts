import type { PineManifest } from "./manifest.js";

/**
 * CLAUDE.md sections 12.2/12.3's static checks, implemented as heuristic
 * regex/structural checks over Pine source text plus the compile
 * manifest -- deliberately NOT a Pine v6 parser or compiler. CLAUDE.md
 * section 3.8 keeps this platform away from fragile automation as a core
 * dependency, and TradingView itself remains "the final acceptance and
 * parity environment for Pine behaviour" (CLAUDE.md section 1) -- this
 * lint layer exists to catch clearly-detectable mistakes before a human
 * or the TradingView compiler ever sees the source, not to replace
 * either.
 */

export type PineLintCode =
  | "FUTURE_REFERENCE"
  | "SUSPICIOUS_NEGATIVE_OFFSET"
  | "UNSAFE_LOOKAHEAD_ON"
  | "UNCONFIRMED_MTF_VALUE"
  | "MISSING_COST_MODEL"
  | "MISSING_SOURCE_IDENTITY"
  | "UNDECLARED_CALC_ON_EVERY_TICK"
  | "UNDECLARED_PYRAMIDING"
  | "SOURCE_MANIFEST_MISMATCH"
  | "UNBOUNDED_OPTIMISABLE_INPUT"
  | "MISSING_ALERT_DEPLOYMENT_FIELDS"
  | "LOW_WARMUP"
  | "NON_STANDARD_CHART"
  | "LARGE_REQUEST_COUNT"
  | "LOWER_TIMEFRAME_AMBIGUITY"
  | "SAME_BAR_STOP_TARGET_ASSUMPTION"
  | "LIMIT_FILL_ASSUMPTION"
  | "LOW_TRADE_COUNT"
  | "HIGH_LEVERAGE"
  | "SESSION_AMBIGUITY";

export interface PineLintFinding {
  code: PineLintCode;
  message: string;
}

export interface PineLintResult {
  errors: PineLintFinding[];
  warnings: PineLintFinding[];
}

/** Marks a line as a reviewed, approved exception to a specific hard-error code (CLAUDE.md 12.2: "unless an approved exception exists"). Captures only the rest of the same line, not subsequent code. */
const APPROVED_EXCEPTION_PATTERN = /pine-lint-allow:([^\n]+)/;

function approvedExceptions(source: string): Set<string> {
  const match = source.match(APPROVED_EXCEPTION_PATTERN);
  if (!match || !match[1]) return new Set();
  return new Set(match[1].split(",").map((code) => code.trim().toUpperCase()));
}

/**
 * Extracts full call expressions for a function name, correctly handling
 * nested parentheses in the arguments (e.g. request.security(...,
 * ta.ema(close, 21)[1], ...)) -- a plain `fn\([^)]*\)` regex stops at the
 * FIRST close-paren, which is wrong as soon as an argument itself
 * contains a call.
 */
function extractCalls(source: string, opener: RegExp): string[] {
  const calls: string[] = [];
  const re = new RegExp(opener.source, opener.flags.includes("g") ? opener.flags : `${opener.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const start = match.index;
    let depth = 1;
    let i = start + match[0].length;
    while (i < source.length && depth > 0) {
      if (source[i] === "(") depth++;
      else if (source[i] === ")") depth--;
      i++;
    }
    calls.push(source.slice(start, i));
  }
  return calls;
}

export interface PineLintContext {
  /** The exact hash this source is claimed to correspond to (CLAUDE.md 12.2: missing source/SDL identity). */
  sourceHash?: string;
  /** SDL section 9.1's segments.warmupBars, for the low-warm-up warning. */
  warmupBars?: number;
  /** SDL section 9.1's market.chartType, for the non-standard-chart warning. */
  chartType?: string;
  /** SDL section 9.1's market.assetClass, for the session-ambiguity warning. */
  assetClass?: string;
  /** A prior/expected closed-trade count, for the low-trade-count warning. Not knowable from source alone. */
  expectedTradeCount?: number;
}

function findNumericArg(source: string, key: string): number | null {
  const match = source.match(new RegExp(`${key}\\s*=\\s*(-?\\d+(?:\\.\\d+)?)`));
  return match ? Number(match[1]) : null;
}

function approxEquals(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

export function lintPineSource(source: string, manifest: PineManifest, context: PineLintContext = {}): PineLintResult {
  const errors: PineLintFinding[] = [];
  const warnings: PineLintFinding[] = [];
  const allowed = approvedExceptions(source);
  const pushError = (code: PineLintCode, message: string) => {
    if (!allowed.has(code)) errors.push({ code, message });
  };
  const pushWarning = (code: PineLintCode, message: string) => {
    if (!allowed.has(code)) warnings.push({ code, message });
  };

  // ---- 12.2 hard errors ----

  if (/\[-\d+\]/.test(source)) {
    pushError("FUTURE_REFERENCE", "Source indexes a series with a negative offset ([-N]), which reads a bar that has not happened yet.");
  }

  if (/offset\s*=\s*-\d+/.test(source)) {
    pushError("SUSPICIOUS_NEGATIVE_OFFSET", "A negative `offset` argument was found; this is almost always a future-data mistake.");
  }

  if (/barmerge\.lookahead_on/.test(source)) {
    pushError("UNSAFE_LOOKAHEAD_ON", "barmerge.lookahead_on enables lookahead and will repaint unless an approved exception is documented.");
  }

  const securityCalls = extractCalls(source, /request\.security\(/);
  for (const call of securityCalls) {
    const hasLookaheadOff = /lookahead\s*=\s*barmerge\.lookahead_off/.test(call);
    const hasConfirmedOffset = /\[\s*[1-9]\d*\s*\]/.test(call);
    if (!hasLookaheadOff && !hasConfirmedOffset) {
      pushError("UNCONFIRMED_MTF_VALUE", `request.security call does not confirm its higher-timeframe value: ${call.slice(0, 80)}`);
    }
  }

  if (!/commission_type/.test(source) || !/commission_value/.test(source)) {
    pushError("MISSING_COST_MODEL", "strategy() must declare both commission_type and commission_value explicitly.");
  }

  if (context.sourceHash && !source.includes(context.sourceHash)) {
    pushError("MISSING_SOURCE_IDENTITY", "The declared sourceHash does not appear anywhere in the source, so the source cannot prove its own identity.");
  }

  if (!/calc_on_every_tick/.test(source)) {
    pushError("UNDECLARED_CALC_ON_EVERY_TICK", "strategy() must declare calc_on_every_tick explicitly (CLAUDE.md 12.1 default).");
  }

  if (!/\bpyramiding\s*=/.test(source)) {
    pushError("UNDECLARED_PYRAMIDING", "strategy() must declare pyramiding explicitly (CLAUDE.md 12.1 default: pyramiding = 0).");
  }

  const mismatchChecks: Array<{ key: string; manifestValue: number }> = [
    { key: "pyramiding", manifestValue: manifest.pyramiding },
    { key: "commission_value", manifestValue: manifest.commissionValue },
    { key: "slippage", manifestValue: manifest.slippageTicks },
    { key: "margin_long", manifestValue: manifest.marginLongPercent },
    { key: "margin_short", manifestValue: manifest.marginShortPercent },
  ];
  for (const { key, manifestValue } of mismatchChecks) {
    const sourceValue = findNumericArg(source, key);
    if (sourceValue !== null && !approxEquals(sourceValue, manifestValue)) {
      pushError(
        "SOURCE_MANIFEST_MISMATCH",
        `Source declares ${key} = ${sourceValue}, but the manifest declares ${manifestValue}.`,
      );
    }
  }

  const numericInputCalls = extractCalls(source, /input\.(?:int|float)\(/);
  for (const call of numericInputCalls) {
    if (!/minval\s*=/.test(call) || !/maxval\s*=/.test(call)) {
      pushError("UNBOUNDED_OPTIMISABLE_INPUT", `Numeric input is missing minval/maxval bounds: ${call.slice(0, 80)}`);
    }
  }

  const alertCalls = extractCalls(source, /\balert\(/);
  // The payload is typically built as a separate string variable before
  // being passed to alert(...), so the version marker is looked up
  // anywhere in the source, not only inside the call's own parentheses.
  const hasVersionedAlert = /schemaVersion|ALERT_PAYLOAD_VERSION/.test(source);
  if (alertCalls.length === 0 || !hasVersionedAlert) {
    pushError("MISSING_ALERT_DEPLOYMENT_FIELDS", "No alert() call with a versioned, structured payload was found.");
  }

  // ---- 12.3 warnings ----

  const lookbackLengths = [...source.matchAll(/ta\.(?:ema|sma|rma|wma|atr|rsi|stdev)\(\s*[^,]+,\s*(\d+)\s*\)/g)].map(
    (m) => Number(m[1]),
  );
  const maxLookback = lookbackLengths.length > 0 ? Math.max(...lookbackLengths) : 0;
  if (context.warmupBars !== undefined && maxLookback > 0 && context.warmupBars < maxLookback * 2) {
    pushWarning("LOW_WARMUP", `Declared warm-up (${context.warmupBars} bars) is less than 2x the longest lookback used (${maxLookback}).`);
  }

  if (context.chartType !== undefined && context.chartType !== "standard") {
    pushWarning("NON_STANDARD_CHART", `Chart type "${context.chartType}" is non-standard; confirm results are not chart-type dependent.`);
  }

  if (securityCalls.length > 5) {
    pushWarning("LARGE_REQUEST_COUNT", `${securityCalls.length} request.security calls found; large request counts can hit platform limits.`);
  }

  for (const call of securityCalls) {
    if (!/timeframe\.period|input\.timeframe/.test(call)) {
      pushWarning("LOWER_TIMEFRAME_AMBIGUITY", `request.security uses a fixed timeframe rather than timeframe.period or an input: ${call.slice(0, 80)}`);
      break;
    }
  }

  const exitCalls = extractCalls(source, /strategy\.exit\(/);
  if (exitCalls.length > 0 && !/barstate\.isconfirmed/.test(source)) {
    pushWarning("SAME_BAR_STOP_TARGET_ASSUMPTION", "strategy.exit is used without a barstate.isconfirmed guard on entry, risking same-bar stop/target assumptions.");
  }

  if (/limit\s*=/.test(source)) {
    pushWarning("LIMIT_FILL_ASSUMPTION", "A limit exit assumes the price is touched and filled exactly; real fills may differ.");
  }

  if (context.expectedTradeCount !== undefined && context.expectedTradeCount < 30) {
    pushWarning("LOW_TRADE_COUNT", `Expected trade count (${context.expectedTradeCount}) is low; statistical confidence will be weak.`);
  }

  if (manifest.marginLongPercent < 50 || manifest.marginShortPercent < 50) {
    pushWarning("HIGH_LEVERAGE", `Margin below 50% implies 2x+ leverage (long ${manifest.marginLongPercent}%, short ${manifest.marginShortPercent}%).`);
  }

  const nonContinuousAssetClasses = new Set(["equity", "futures", "equity_option"]);
  if (
    context.assetClass !== undefined &&
    nonContinuousAssetClasses.has(context.assetClass) &&
    !/input\.session\(/.test(source)
  ) {
    pushWarning("SESSION_AMBIGUITY", `Asset class "${context.assetClass}" typically trades within a session, but no input.session() was found.`);
  }

  return { errors, warnings };
}
