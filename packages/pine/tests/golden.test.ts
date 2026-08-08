import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lintPineSource } from "../src/lint.js";
import { examplePineManifest } from "../src/manifest.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, "../../../pine/fixtures");

function readFixture(name: string): string {
  return readFileSync(path.join(FIXTURES_DIR, name), "utf8");
}

/**
 * CLAUDE.md section 12.4: "Any runner or parser change must pass the
 * golden suite." Each fixture is deliberately short and focused on one
 * named behaviour, not a maximally-compliant full strategy -- so rather
 * than asserting zero lint findings across the board (which would force
 * every fixture to restate the entire 12.1 checklist), each fixture is
 * checked against the one error/warning code it specifically exists to
 * demonstrate a clean pattern for, plus a light content-presence check
 * for the construct it's meant to show.
 */
describe("golden Pine fixtures (CLAUDE.md 12.4)", () => {
  const baselineClean: Array<[name: string, contains: string]> = [
    ["market-entry-next-bar.pine", "barstate.isconfirmed"],
    ["process-on-close.pine", "process_orders_on_close = true"],
    ["stop-and-target.pine", "strategy.exit("],
    ["long-short-reversal.pine", "strategy.short"],
    ["no-pyramiding.pine", "pyramiding = 0"],
    ["session-filter.pine", "input.session("],
    ["commission.pine", "commission_value"],
    ["slippage.pine", "slippage = 2"],
    ["margin.pine", "margin_long"],
    ["date-windows.pine", "input.time("],
  ];

  it.each(baselineClean)("%s: demonstrates its construct and has no baseline hard errors", (name, contains) => {
    const source = readFixture(name);
    expect(source).toContain(contains);

    const result = lintPineSource(source, examplePineManifest);
    const baselineCodes = [
      "MISSING_COST_MODEL",
      "UNDECLARED_CALC_ON_EVERY_TICK",
      "UNDECLARED_PYRAMIDING",
      "SOURCE_MANIFEST_MISMATCH",
      "UNBOUNDED_OPTIMISABLE_INPUT",
      "FUTURE_REFERENCE",
      "SUSPICIOUS_NEGATIVE_OFFSET",
      "UNSAFE_LOOKAHEAD_ON",
    ];
    for (const code of baselineCodes) {
      expect(result.errors.map((e) => e.code)).not.toContain(code);
    }
  });

  it("confirmed-htf-value.pine does not trigger UNCONFIRMED_MTF_VALUE", () => {
    const source = readFixture("confirmed-htf-value.pine");
    expect(source).toContain("lookahead = barmerge.lookahead_off");
    const result = lintPineSource(source, examplePineManifest);
    expect(result.errors.map((e) => e.code)).not.toContain("UNCONFIRMED_MTF_VALUE");
  });

  it("alert-payloads.pine does not trigger MISSING_ALERT_DEPLOYMENT_FIELDS", () => {
    const source = readFixture("alert-payloads.pine");
    expect(source).toContain("schemaVersion");
    const result = lintPineSource(source, examplePineManifest);
    expect(result.errors.map((e) => e.code)).not.toContain("MISSING_ALERT_DEPLOYMENT_FIELDS");
  });
});
