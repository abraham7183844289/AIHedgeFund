import { describe, expect, it } from "vitest";
import {
  STRATEGY_DEFINITION_SCHEMA_VERSION,
  StrategyDefinitionSchema,
  exampleStrategyDefinition,
} from "../../src/schemas/strategy-definition.js";

describe("StrategyDefinitionSchema", () => {
  it("exports a schemaVersion", () => {
    expect(STRATEGY_DEFINITION_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => StrategyDefinitionSchema.parse(exampleStrategyDefinition)).not.toThrow();
  });

  it("rejects oneStopOneTarget: false", () => {
    const invalid = {
      ...exampleStrategyDefinition,
      risk: { ...exampleStrategyDefinition.risk, oneStopOneTarget: false },
    };
    expect(StrategyDefinitionSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an empty directions array", () => {
    const invalid = {
      ...exampleStrategyDefinition,
      strategy: { ...exampleStrategyDefinition.strategy, directions: [] },
    };
    expect(StrategyDefinitionSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a negative pyramiding value", () => {
    const invalid = {
      ...exampleStrategyDefinition,
      execution: { ...exampleStrategyDefinition.execution, pyramiding: -1 },
    };
    expect(StrategyDefinitionSchema.safeParse(invalid).success).toBe(false);
  });
});
