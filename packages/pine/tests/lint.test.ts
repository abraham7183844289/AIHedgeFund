import { describe, expect, it } from "vitest";
import { lintPineSource } from "../src/lint.js";
import { examplePineManifest } from "../src/manifest.js";

const HEADER = `strategy("x", pyramiding = 0, calc_on_every_tick = false, commission_type = strategy.commission.percent, commission_value = 0.05)`;

function errorCodes(source: string, context = {}) {
  return lintPineSource(source, examplePineManifest, context).errors.map((e) => e.code);
}
function warningCodes(source: string, context = {}) {
  return lintPineSource(source, examplePineManifest, context).warnings.map((w) => w.code);
}

describe("lintPineSource hard errors (CLAUDE.md 12.2)", () => {
  it("flags a future reference (negative bracket offset)", () => {
    expect(errorCodes(`${HEADER}\nx = close[-1]`)).toContain("FUTURE_REFERENCE");
  });

  it("flags a suspicious negative offset argument", () => {
    expect(errorCodes(`${HEADER}\nx = ta.valuewhen(true, close, offset = -3)`)).toContain("SUSPICIOUS_NEGATIVE_OFFSET");
  });

  it("flags unsafe barmerge.lookahead_on", () => {
    expect(errorCodes(`${HEADER}\nx = request.security(syminfo.tickerid, "D", close, lookahead = barmerge.lookahead_on)`)).toContain(
      "UNSAFE_LOOKAHEAD_ON",
    );
  });

  it("allows barmerge.lookahead_on when an approved exception is declared", () => {
    expect(
      errorCodes(`${HEADER}\n// pine-lint-allow: UNSAFE_LOOKAHEAD_ON\nx = request.security(syminfo.tickerid, "D", close, lookahead = barmerge.lookahead_on)`),
    ).not.toContain("UNSAFE_LOOKAHEAD_ON");
  });

  it("flags an unconfirmed higher-timeframe value", () => {
    expect(errorCodes(`${HEADER}\nx = request.security(syminfo.tickerid, "D", close)`)).toContain("UNCONFIRMED_MTF_VALUE");
  });

  it("accepts a confirmed higher-timeframe value (lookahead_off)", () => {
    expect(errorCodes(`${HEADER}\nx = request.security(syminfo.tickerid, "D", close, lookahead = barmerge.lookahead_off)`)).not.toContain(
      "UNCONFIRMED_MTF_VALUE",
    );
  });

  it("accepts a confirmed higher-timeframe value ([1] offset)", () => {
    expect(errorCodes(`${HEADER}\nx = request.security(syminfo.tickerid, "D", close[1])`)).not.toContain("UNCONFIRMED_MTF_VALUE");
  });

  it("flags a missing cost model", () => {
    expect(errorCodes(`strategy("x", pyramiding = 0, calc_on_every_tick = false)`)).toContain("MISSING_COST_MODEL");
  });

  it("flags missing source identity when sourceHash is declared but absent from source", () => {
    expect(errorCodes(HEADER, { sourceHash: "sha256:expected" })).toContain("MISSING_SOURCE_IDENTITY");
  });

  it("accepts source identity when the hash literally appears", () => {
    expect(errorCodes(`${HEADER}\nvar string SOURCE_HASH = "sha256:expected"`, { sourceHash: "sha256:expected" })).not.toContain(
      "MISSING_SOURCE_IDENTITY",
    );
  });

  it("flags undeclared calc_on_every_tick", () => {
    expect(errorCodes(`strategy("x", pyramiding = 0, commission_type = strategy.commission.percent, commission_value = 0.05)`)).toContain(
      "UNDECLARED_CALC_ON_EVERY_TICK",
    );
  });

  it("flags undeclared pyramiding", () => {
    expect(
      errorCodes(`strategy("x", calc_on_every_tick = false, commission_type = strategy.commission.percent, commission_value = 0.05)`),
    ).toContain("UNDECLARED_PYRAMIDING");
  });

  it("flags a source/manifest mismatch", () => {
    // examplePineManifest.pyramiding is 0; declaring 3 in source only
    // (findNumericArg matches the first occurrence, so pyramiding must
    // not also appear in a header value that already agrees with 0).
    const mismatched = `strategy("x", pyramiding = 3, calc_on_every_tick = false, commission_type = strategy.commission.percent, commission_value = 0.05)`;
    expect(errorCodes(mismatched)).toContain("SOURCE_MANIFEST_MISMATCH");
  });

  it("flags an unbounded optimisable input", () => {
    expect(errorCodes(`${HEADER}\nx = input.int(20, "Length")`)).toContain("UNBOUNDED_OPTIMISABLE_INPUT");
  });

  it("accepts a bounded optimisable input", () => {
    expect(errorCodes(`${HEADER}\nx = input.int(20, "Length", minval = 5, maxval = 100)`)).not.toContain("UNBOUNDED_OPTIMISABLE_INPUT");
  });

  it("flags missing alert deployment fields when there is no alert() call", () => {
    expect(errorCodes(HEADER)).toContain("MISSING_ALERT_DEPLOYMENT_FIELDS");
  });

  it("flags missing alert deployment fields when alert() has no version marker", () => {
    expect(errorCodes(`${HEADER}\nalert("plain text", alert.freq_once_per_bar)`)).toContain("MISSING_ALERT_DEPLOYMENT_FIELDS");
  });

  it("accepts a versioned alert payload", () => {
    expect(
      errorCodes(`${HEADER}\nvar string ALERT_PAYLOAD_VERSION = "1.0.0"\nalert('{"schemaVersion":"1.0.0"}', alert.freq_once_per_bar)`),
    ).not.toContain("MISSING_ALERT_DEPLOYMENT_FIELDS");
  });
});

describe("lintPineSource warnings (CLAUDE.md 12.3)", () => {
  it("flags a large request count", () => {
    const calls = Array.from({ length: 6 }, (_, i) => `x${i} = request.security(syminfo.tickerid, "D", close)`).join("\n");
    expect(warningCodes(`${HEADER}\n${calls}`)).toContain("LARGE_REQUEST_COUNT");
  });

  it("flags a limit-fill assumption", () => {
    expect(warningCodes(`${HEADER}\nstrategy.exit("x", limit = close)`)).toContain("LIMIT_FILL_ASSUMPTION");
  });

  it("flags a same-bar stop/target assumption when isconfirmed is never used", () => {
    expect(warningCodes(`${HEADER}\nstrategy.exit("x", stop = close)`)).toContain("SAME_BAR_STOP_TARGET_ASSUMPTION");
  });

  it("does not flag same-bar assumption when isconfirmed guards entries", () => {
    expect(warningCodes(`${HEADER}\nx = barstate.isconfirmed\nstrategy.exit("x", stop = close)`)).not.toContain(
      "SAME_BAR_STOP_TARGET_ASSUMPTION",
    );
  });

  it("flags high leverage from margin below 50%", () => {
    const leveraged = { ...examplePineManifest, marginLongPercent: 25, marginShortPercent: 25 };
    expect(lintPineSource(HEADER, leveraged).warnings.map((w) => w.code)).toContain("HIGH_LEVERAGE");
  });

  it("flags a low expected trade count when provided", () => {
    expect(warningCodes(HEADER, { expectedTradeCount: 5 })).toContain("LOW_TRADE_COUNT");
  });

  it("does not flag low trade count when not provided", () => {
    expect(warningCodes(HEADER)).not.toContain("LOW_TRADE_COUNT");
  });

  it("flags session ambiguity for a session-bound asset class without input.session", () => {
    expect(warningCodes(HEADER, { assetClass: "equity" })).toContain("SESSION_AMBIGUITY");
  });

  it("does not flag session ambiguity when input.session is present", () => {
    expect(warningCodes(`${HEADER}\ns = input.session("0930-1600", "Session")`, { assetClass: "equity" })).not.toContain(
      "SESSION_AMBIGUITY",
    );
  });
});
