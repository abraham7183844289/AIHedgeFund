import { describe, expect, it } from "vitest";
import {
  PAPER_ORDER_SCHEMA_VERSION,
  PaperOrderSchema,
  examplePaperOrder,
} from "../../src/schemas/paper-order.js";

describe("PaperOrderSchema", () => {
  it("exports a schemaVersion", () => {
    expect(PAPER_ORDER_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => PaperOrderSchema.parse(examplePaperOrder)).not.toThrow();
  });

  it("rejects an unknown status", () => {
    const invalid = { ...examplePaperOrder, status: "PARTIALLY_FILLED" };
    expect(PaperOrderSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a non-positive quantity", () => {
    const invalid = { ...examplePaperOrder, quantity: 0 };
    expect(PaperOrderSchema.safeParse(invalid).success).toBe(false);
  });
});
