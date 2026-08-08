import { describe, expect, it } from "vitest";
import {
  FORWARD_SIGNAL_SCHEMA_VERSION,
  ForwardSignalSchema,
  exampleForwardSignal,
} from "../../src/schemas/forward-signal.js";

describe("ForwardSignalSchema", () => {
  it("exports the arf.signal.v1 schema tag", () => {
    expect(FORWARD_SIGNAL_SCHEMA_VERSION).toBe("arf.signal.v1");
  });

  it("parses a valid example", () => {
    expect(() => ForwardSignalSchema.parse(exampleForwardSignal)).not.toThrow();
  });

  it("rejects a non-positive price", () => {
    const invalid = { ...exampleForwardSignal, price: -1 };
    expect(ForwardSignalSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an unknown eventType", () => {
    const invalid = { ...exampleForwardSignal, eventType: "PING" };
    expect(ForwardSignalSchema.safeParse(invalid).success).toBe(false);
  });

  it("accepts a null stopPrice/targetPrice for a flatten signal", () => {
    const valid = {
      ...exampleForwardSignal,
      eventType: "FLATTEN",
      stopPrice: null,
      targetPrice: null,
    };
    expect(ForwardSignalSchema.safeParse(valid).success).toBe(true);
  });
});
