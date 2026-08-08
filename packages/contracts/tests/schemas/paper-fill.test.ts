import { describe, expect, it } from "vitest";
import {
  PAPER_FILL_SCHEMA_VERSION,
  PaperFillSchema,
  examplePaperFill,
} from "../../src/schemas/paper-fill.js";

describe("PaperFillSchema", () => {
  it("exports a schemaVersion", () => {
    expect(PAPER_FILL_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => PaperFillSchema.parse(examplePaperFill)).not.toThrow();
  });

  it("rejects a negative latencyMs", () => {
    const invalid = { ...examplePaperFill, latencyMs: -1 };
    expect(PaperFillSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a non-positive fillQuantity", () => {
    const invalid = { ...examplePaperFill, fillQuantity: 0 };
    expect(PaperFillSchema.safeParse(invalid).success).toBe(false);
  });
});
