import { describe, expect, it } from "vitest";
import {
  STATE_TRANSITION_SCHEMA_VERSION,
  StateTransitionSchema,
  exampleStateTransition,
} from "../../src/schemas/state-transition.js";

describe("StateTransitionSchema", () => {
  it("exports a schemaVersion", () => {
    expect(STATE_TRANSITION_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => StateTransitionSchema.parse(exampleStateTransition)).not.toThrow();
  });

  it("rejects an unknown fromState", () => {
    const invalid = { ...exampleStateTransition, fromState: "SOMETHING_ELSE" };
    expect(StateTransitionSchema.safeParse(invalid).success).toBe(false);
  });

  it("requires overrideReason when humanOverride is true", () => {
    const invalid = { ...exampleStateTransition, humanOverride: true };
    expect(StateTransitionSchema.safeParse(invalid).success).toBe(false);
  });

  it("accepts humanOverride true with an overrideReason", () => {
    const valid = {
      ...exampleStateTransition,
      humanOverride: true,
      overrideReason: "Manually cleared after infra incident review.",
    };
    expect(StateTransitionSchema.safeParse(valid).success).toBe(true);
  });
});
