import { describe, expect, it } from "vitest";
import {
  AGENT_OUTPUT_SCHEMA_VERSION,
  AgentOutputSchema,
  exampleAgentOutput,
} from "../../src/schemas/agent-output.js";

describe("AgentOutputSchema", () => {
  it("exports a schemaVersion", () => {
    expect(AGENT_OUTPUT_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => AgentOutputSchema.parse(exampleAgentOutput)).not.toThrow();
  });

  it("rejects a confidence outside [0, 1]", () => {
    const invalid = { ...exampleAgentOutput, confidence: 1.5 };
    expect(AgentOutputSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an unknown status", () => {
    const invalid = { ...exampleAgentOutput, status: "PARTIAL" };
    expect(AgentOutputSchema.safeParse(invalid).success).toBe(false);
  });

  it("accepts a BLOCKED output with no payload", () => {
    const blocked = {
      ...exampleAgentOutput,
      status: "BLOCKED",
      payload: undefined,
      blockedReason: "Required dataset checksum unavailable.",
    };
    expect(AgentOutputSchema.safeParse(blocked).success).toBe(true);
  });
});
