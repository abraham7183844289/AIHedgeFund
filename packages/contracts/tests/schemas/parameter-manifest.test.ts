import { describe, expect, it } from "vitest";
import {
  PARAMETER_MANIFEST_SCHEMA_VERSION,
  ParameterManifestSchema,
  exampleParameterManifest,
} from "../../src/schemas/parameter-manifest.js";

describe("ParameterManifestSchema", () => {
  it("exports a schemaVersion", () => {
    expect(PARAMETER_MANIFEST_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => ParameterManifestSchema.parse(exampleParameterManifest)).not.toThrow();
  });

  it("rejects an empty parameters array", () => {
    const invalid = { ...exampleParameterManifest, parameters: [] };
    expect(ParameterManifestSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a parameter with an unknown type", () => {
    const invalid = {
      ...exampleParameterManifest,
      parameters: [{ key: "x", type: "decimal", default: 1 }],
    };
    expect(ParameterManifestSchema.safeParse(invalid).success).toBe(false);
  });
});
