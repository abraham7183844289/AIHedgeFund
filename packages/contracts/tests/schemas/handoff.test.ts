import { describe, expect, it } from "vitest";
import { HANDOFF_SCHEMA_VERSION, HandoffSchema, exampleHandoff } from "../../src/schemas/handoff.js";

describe("HandoffSchema", () => {
  it("exports a schemaVersion", () => {
    expect(HANDOFF_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => HandoffSchema.parse(exampleHandoff)).not.toThrow();
  });

  it("rejects a handoff missing requestedAction", () => {
    const { requestedAction: _omit, ...invalid } = exampleHandoff;
    expect(HandoffSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an unknown toRole", () => {
    const invalid = { ...exampleHandoff, toRole: "NOT_A_ROLE" };
    expect(HandoffSchema.safeParse(invalid).success).toBe(false);
  });
});
