import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseTradingViewCsv } from "../src/parse.js";
import type { ParsedPerformanceSummary, ParsedTrade } from "../src/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("parseTradingViewCsv: List of Trades", () => {
  it("parses the US (comma-delimited, dot-decimal) variant", () => {
    const result = parseTradingViewCsv(fixture("list-of-trades-us.csv"));
    expect(result.status).toBe("PARSED");
    if (result.status !== "PARSED" || result.reportType !== "LIST_OF_TRADES") throw new Error("expected LIST_OF_TRADES");

    const trades = result.data as ParsedTrade[];
    expect(trades).toHaveLength(2);
    expect(trades[0]).toMatchObject({ tradeNumber: 1, direction: "LONG", entryPrice: 42150.5, exitPrice: 42890.25, quantity: 0.5, profit: 369.88 });
    expect(trades[1]).toMatchObject({ tradeNumber: 2, direction: "SHORT", profit: 134.78, drawdown: 45.2 });

    // Trade #3 has only an entry row (still open) -- skipped with a warning, not an error.
    expect(result.warnings.some((w) => w.code === "INCOMPLETE_TRADE")).toBe(true);
  });

  it("parses the EU (semicolon-delimited, comma-decimal) variant identically in substance", () => {
    const result = parseTradingViewCsv(fixture("list-of-trades-eu.csv"));
    expect(result.status).toBe("PARSED");
    if (result.status !== "PARSED" || result.reportType !== "LIST_OF_TRADES") throw new Error("expected LIST_OF_TRADES");

    const trades = result.data as ParsedTrade[];
    expect(trades).toHaveLength(2);
    expect(trades[0]).toMatchObject({ tradeNumber: 1, direction: "LONG", entryPrice: 42150.5, exitPrice: 42890.25, profit: 369.88 });
    expect(trades[1]).toMatchObject({ tradeNumber: 2, direction: "SHORT", profit: 134.78 });
    expect(result.warnings).toHaveLength(0);
  });

  it("rejects a file missing a required column rather than guessing", () => {
    const broken = "Trade #,Type,Date/Time,Price,Contracts\n1,Entry Long,2024-01-15,100,1\n";
    const result = parseTradingViewCsv(broken);
    expect(result.status).toBe("REJECTED");
    if (result.status !== "REJECTED") throw new Error("expected rejection");
    expect(result.reportType).toBe("LIST_OF_TRADES");
    expect(result.reason).toContain("Profit");
  });
});

describe("parseTradingViewCsv: Performance Summary", () => {
  it("parses the US variant, preserving non-numeric values as-is", () => {
    const result = parseTradingViewCsv(fixture("performance-summary-us.csv"));
    expect(result.status).toBe("PARSED");
    if (result.status !== "PARSED" || result.reportType !== "PERFORMANCE_SUMMARY") throw new Error("expected PERFORMANCE_SUMMARY");

    const { metrics } = result.data as ParsedPerformanceSummary;
    expect(metrics["Net Profit"]).toBe(504.66);
    expect(metrics["Total Trades"]).toBe(2);
    expect(metrics["Percent Profitable"]).toBe(100);
    expect(metrics["Profit Factor"]).toBe("N/A");
  });

  it("parses the EU variant", () => {
    const result = parseTradingViewCsv(fixture("performance-summary-eu.csv"));
    expect(result.status).toBe("PARSED");
    if (result.status !== "PARSED" || result.reportType !== "PERFORMANCE_SUMMARY") throw new Error("expected PERFORMANCE_SUMMARY");

    const { metrics } = result.data as ParsedPerformanceSummary;
    expect(metrics["Net Profit"]).toBe(504.66);
    expect(metrics["Max Drawdown"]).toBe(45.2);
  });
});

describe("parseTradingViewCsv: general rejection cases", () => {
  it("rejects an empty file", () => {
    const result = parseTradingViewCsv("");
    expect(result.status).toBe("REJECTED");
    if (result.status !== "REJECTED") throw new Error("expected rejection");
    expect(result.reason).toContain("empty");
  });

  it("rejects unrecognised headers rather than guessing a report type", () => {
    const result = parseTradingViewCsv("Foo,Bar,Baz\n1,2,3\n");
    expect(result.status).toBe("REJECTED");
    if (result.status !== "REJECTED") throw new Error("expected rejection");
    expect(result.reportType).toBe("UNKNOWN");
  });
});
