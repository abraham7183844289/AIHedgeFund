import { describe, expect, it } from "vitest";
import {
  IDEMPOTENCY_RECORD_SCHEMA_VERSION,
  IdempotencyRecordSchema,
  exampleIdempotencyRecord,
} from "../../src/schemas/idempotency-record.js";

describe("IdempotencyRecordSchema", () => {
  it("exports a schemaVersion", () => {
    expect(IDEMPOTENCY_RECORD_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => IdempotencyRecordSchema.parse(exampleIdempotencyRecord)).not.toThrow();
  });

  it("rejects an empty key", () => {
    const invalid = { ...exampleIdempotencyRecord, key: "" };
    expect(IdempotencyRecordSchema.safeParse(invalid).success).toBe(false);
  });

  it("accepts a populated responseRef once a response exists", () => {
    const valid = { ...exampleIdempotencyRecord, responseRef: "campaigns/018f4b3a" };
    expect(IdempotencyRecordSchema.safeParse(valid).success).toBe(true);
  });
});
