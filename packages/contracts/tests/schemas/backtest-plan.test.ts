import { describe, expect, it } from "vitest";
import {
  BACKTEST_PLAN_SCHEMA_VERSION,
  BacktestPlanSchema,
  exampleBacktestPlan,
} from "../../src/schemas/backtest-plan.js";

describe("BacktestPlanSchema", () => {
  it("exports a schemaVersion", () => {
    expect(BACKTEST_PLAN_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => BacktestPlanSchema.parse(exampleBacktestPlan)).not.toThrow();
  });

  it("rejects an empty stages array", () => {
    const invalid = { ...exampleBacktestPlan, stages: [] };
    expect(BacktestPlanSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an unknown stage name", () => {
    const invalid = {
      ...exampleBacktestPlan,
      stages: [{ stage: "PRE_FLIGHT", status: "QUEUED" }],
    };
    expect(BacktestPlanSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a non-positive pineVersion", () => {
    const invalid = {
      ...exampleBacktestPlan,
      reproducibility: { ...exampleBacktestPlan.reproducibility, pineVersion: 0 },
    };
    expect(BacktestPlanSchema.safeParse(invalid).success).toBe(false);
  });
});
