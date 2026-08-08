import { describe, expect, it } from "vitest";
import { createId, StrategyVersionIdSchema } from "../src/ids.js";

describe("ids", () => {
  it("createId generates a valid UUID", () => {
    const id = createId<"StrategyVersionId">();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("createId generates unique values", () => {
    const a = createId<"StrategyVersionId">();
    const b = createId<"StrategyVersionId">();
    expect(a).not.toBe(b);
  });

  it("idSchema parses a valid UUID and brands it", () => {
    const parsed = StrategyVersionIdSchema.parse("018f4b3a-6e3a-7c4e-9b1a-000000000030");
    expect(parsed).toBe("018f4b3a-6e3a-7c4e-9b1a-000000000030");
  });

  it("idSchema rejects a non-UUID string", () => {
    expect(() => StrategyVersionIdSchema.parse("not-a-uuid")).toThrow();
  });
});
