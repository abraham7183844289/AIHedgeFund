import { describe, expect, it } from "vitest";
import {
  AGENT_TASK_SCHEMA_VERSION,
  AgentTaskSchema,
  exampleAgentTask,
} from "../../src/schemas/agent-task.js";

describe("AgentTaskSchema", () => {
  it("exports a schemaVersion", () => {
    expect(AGENT_TASK_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => AgentTaskSchema.parse(exampleAgentTask)).not.toThrow();
  });

  it("rejects a non-positive budget", () => {
    const invalid = {
      ...exampleAgentTask,
      budget: { ...exampleAgentTask.budget, maxCostUsd: 0 },
    };
    expect(AgentTaskSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an unknown role", () => {
    const invalid = { ...exampleAgentTask, role: "STRATEGY_INTERN" };
    expect(AgentTaskSchema.safeParse(invalid).success).toBe(false);
  });
});
