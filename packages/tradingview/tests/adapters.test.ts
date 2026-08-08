import { describe, expect, it } from "vitest";
import { identifyReportType } from "../src/report-type.js";
import { matchesListOfTrades, parseListOfTrades } from "../src/adapters/list-of-trades-v1.js";
import { matchesPerformanceSummary, parsePerformanceSummary } from "../src/adapters/performance-summary-v1.js";

describe("identifyReportType", () => {
  it("identifies List of Trades headers", () => {
    expect(identifyReportType(["Trade #", "Type", "Date/Time", "Price"])).toBe("LIST_OF_TRADES");
  });

  it("identifies Performance Summary headers", () => {
    expect(identifyReportType(["Metric", "Value"])).toBe("PERFORMANCE_SUMMARY");
  });

  it("returns UNKNOWN for an unrecognised header set", () => {
    expect(identifyReportType(["Foo", "Bar"])).toBe("UNKNOWN");
  });
});

describe("matchesListOfTrades / matchesPerformanceSummary", () => {
  it("does not cross-match", () => {
    expect(matchesListOfTrades(["Metric", "Value"])).toBe(false);
    expect(matchesPerformanceSummary(["Trade #", "Type", "Date/Time"])).toBe(false);
  });
});

describe("parseListOfTrades: row-grouping edge cases", () => {
  it("warns and skips a trade with three rows instead of guessing which two are the real pair", () => {
    const rows = [
      { "Trade #": "1", Type: "Entry Long", "Date/Time": "t1", Price: "100", Contracts: "1", Profit: "", "Profit %": "", "Cum. Profit": "", "Run-up": "", Drawdown: "" },
      { "Trade #": "1", Type: "Exit Long", "Date/Time": "t2", Price: "110", Contracts: "1", Profit: "10", "Profit %": "10%", "Cum. Profit": "10", "Run-up": "10", Drawdown: "0" },
      { "Trade #": "1", Type: "Entry Long", "Date/Time": "t3", Price: "105", Contracts: "1", Profit: "", "Profit %": "", "Cum. Profit": "", "Run-up": "", Drawdown: "" },
    ];
    const { trades, warnings } = parseListOfTrades(rows, "us");
    expect(trades).toHaveLength(0);
    expect(warnings.map((w) => w.code)).toContain("UNEXPECTED_TRADE_ROW_COUNT");
  });

  it("warns and skips a trade whose rows don't distinguish entry from exit", () => {
    const rows = [
      { "Trade #": "1", Type: "Long", "Date/Time": "t1", Price: "100", Contracts: "1", Profit: "", "Profit %": "", "Cum. Profit": "", "Run-up": "", Drawdown: "" },
      { "Trade #": "1", Type: "Long", "Date/Time": "t2", Price: "110", Contracts: "1", Profit: "10", "Profit %": "10%", "Cum. Profit": "10", "Run-up": "10", Drawdown: "0" },
    ];
    const { trades, warnings } = parseListOfTrades(rows, "us");
    expect(trades).toHaveLength(0);
    expect(warnings.map((w) => w.code)).toContain("UNRECOGNISED_TRADE_ROW_TYPE");
  });

  it("warns and skips a row with no Trade # value", () => {
    const rows = [
      { "Trade #": "", Type: "Entry Long", "Date/Time": "t1", Price: "100", Contracts: "1", Profit: "", "Profit %": "", "Cum. Profit": "", "Run-up": "", Drawdown: "" },
    ];
    const { warnings } = parseListOfTrades(rows, "us");
    expect(warnings.map((w) => w.code)).toContain("MISSING_TRADE_NUMBER");
  });
});

describe("parsePerformanceSummary", () => {
  it("warns and skips a row with no Metric name", () => {
    const rows = [{ Metric: "", Value: "1" }];
    const { warnings } = parsePerformanceSummary(rows, "us");
    expect(warnings.map((w) => w.code)).toContain("MISSING_METRIC_NAME");
  });
});
