import { describe, expect, it } from "vitest";
import { detectDelimiter, inferNumberLocale, parseLocaleNumber, splitCsvLine } from "../src/csv.js";

describe("splitCsvLine", () => {
  it("splits a plain comma-delimited line", () => {
    expect(splitCsvLine("a,b,c", ",")).toEqual(["a", "b", "c"]);
  });

  it("splits a semicolon-delimited line", () => {
    expect(splitCsvLine("a;b;c", ";")).toEqual(["a", "b", "c"]);
  });

  it("honours a quoted field containing the delimiter", () => {
    expect(splitCsvLine('a,"b,still-b",c', ",")).toEqual(["a", "b,still-b", "c"]);
  });

  it("unescapes a doubled quote inside a quoted field", () => {
    expect(splitCsvLine('a,"say ""hi""",c', ",")).toEqual(["a", 'say "hi"', "c"]);
  });

  it("trims surrounding whitespace on unquoted fields", () => {
    expect(splitCsvLine("a, b , c", ",")).toEqual(["a", "b", "c"]);
  });
});

describe("detectDelimiter", () => {
  it("detects a comma-delimited header", () => {
    expect(detectDelimiter("Trade #,Type,Date/Time")).toBe(",");
  });

  it("detects a semicolon-delimited header", () => {
    expect(detectDelimiter("Trade #;Type;Date/Time")).toBe(";");
  });

  it("detects a tab-delimited header", () => {
    expect(detectDelimiter("Trade #\tType\tDate/Time")).toBe("\t");
  });

  it("returns null for a single-column header (nothing to detect)", () => {
    expect(detectDelimiter("OnlyOneColumn")).toBeNull();
  });
});

describe("inferNumberLocale", () => {
  it("infers US formatting for comma and tab delimiters", () => {
    expect(inferNumberLocale(",")).toBe("us");
    expect(inferNumberLocale("\t")).toBe("us");
  });

  it("infers EU formatting for semicolon delimiters", () => {
    expect(inferNumberLocale(";")).toBe("eu");
  });
});

describe("parseLocaleNumber", () => {
  it("parses a plain US number", () => {
    expect(parseLocaleNumber("42890.25", "us")).toBe(42890.25);
  });

  it("parses a US number with thousands separators", () => {
    expect(parseLocaleNumber("1,234.56", "us")).toBe(1234.56);
  });

  it("parses a plain EU number", () => {
    expect(parseLocaleNumber("42890,25", "eu")).toBe(42890.25);
  });

  it("parses an EU number with thousands separators", () => {
    expect(parseLocaleNumber("1.234,56", "eu")).toBe(1234.56);
  });

  it("parses a parenthesised negative value", () => {
    expect(parseLocaleNumber("(123.45)", "us")).toBe(-123.45);
  });

  it("parses a percentage sign", () => {
    expect(parseLocaleNumber("0.88%", "us")).toBe(0.88);
  });

  it("strips a currency symbol", () => {
    expect(parseLocaleNumber("$369.88", "us")).toBe(369.88);
  });

  it("returns null for an empty value rather than guessing", () => {
    expect(parseLocaleNumber("", "us")).toBeNull();
    expect(parseLocaleNumber("N/A", "us")).toBeNull();
  });

  it("returns null for an EU-formatted number parsed as US (ambiguous/wrong locale)", () => {
    expect(parseLocaleNumber("1.234,56", "us")).toBeNull();
  });
});
