import { describe, expect, it } from "vitest";
import {
  BACKTEST_RUN_RESULT_SCHEMA_VERSION,
  BacktestRunResultSchema,
  exampleBacktestRunResult,
} from "../../src/schemas/backtest-run-result.js";

describe("BacktestRunResultSchema", () => {
  it("exports a schemaVersion", () => {
    expect(BACKTEST_RUN_RESULT_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => BacktestRunResultSchema.parse(exampleBacktestRunResult)).not.toThrow();
  });

  it("rejects a pyramiding value other than 1", () => {
    const invalid = {
      ...exampleBacktestRunResult,
      executionModel: { ...exampleBacktestRunResult.executionModel, pyramiding: 2 },
    };
    expect(BacktestRunResultSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a winRatePct above 100", () => {
    const invalid = {
      ...exampleBacktestRunResult,
      metrics: { ...exampleBacktestRunResult.metrics, winRatePct: 150 },
    };
    expect(BacktestRunResultSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a malformed monthlyReturnSeries month label", () => {
    const invalid = {
      ...exampleBacktestRunResult,
      metrics: {
        ...exampleBacktestRunResult.metrics,
        monthlyReturnSeries: [{ month: "Jan-2025", returnPct: 1 }],
      },
    };
    expect(BacktestRunResultSchema.safeParse(invalid).success).toBe(false);
  });
});
