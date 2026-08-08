import { describe, expect, it } from "vitest";
import {
  DOMAIN_EVENT_SCHEMA_VERSION,
  DomainEventSchema,
  exampleDomainEvent,
} from "../../src/schemas/domain-event.js";

describe("DomainEventSchema", () => {
  it("exports a schemaVersion", () => {
    expect(DOMAIN_EVENT_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => DomainEventSchema.parse(exampleDomainEvent)).not.toThrow();
  });

  it("rejects a negative aggregateVersion", () => {
    const invalid = { ...exampleDomainEvent, aggregateVersion: -1 };
    expect(DomainEventSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an unknown actor type", () => {
    const invalid = { ...exampleDomainEvent, actor: { type: "ROBOT", id: "x" } };
    expect(DomainEventSchema.safeParse(invalid).success).toBe(false);
  });
});
