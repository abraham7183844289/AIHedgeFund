import { describe, expect, it } from "vitest";
import { IDEA_CARD_SCHEMA_VERSION, IdeaCardSchema, exampleIdeaCard } from "../../src/schemas/idea-card.js";

describe("IdeaCardSchema", () => {
  it("exports a schemaVersion", () => {
    expect(IDEA_CARD_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => IdeaCardSchema.parse(exampleIdeaCard)).not.toThrow();
  });

  it("rejects an unknown recommendation value", () => {
    const invalid = { ...exampleIdeaCard, recommendation: "MAYBE" };
    expect(IdeaCardSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a noveltyScore outside [0, 1]", () => {
    const invalid = { ...exampleIdeaCard, noveltyScore: 1.5 };
    expect(IdeaCardSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an empty targetAssets array", () => {
    const invalid = { ...exampleIdeaCard, targetAssets: [] };
    expect(IdeaCardSchema.safeParse(invalid).success).toBe(false);
  });
});
