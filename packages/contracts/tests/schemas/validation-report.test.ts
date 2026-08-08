import { describe, expect, it } from "vitest";
import {
  VALIDATION_REPORT_SCHEMA_VERSION,
  ValidationReportSchema,
  exampleValidationReport,
} from "../../src/schemas/validation-report.js";

describe("ValidationReportSchema", () => {
  it("exports a schemaVersion", () => {
    expect(VALIDATION_REPORT_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => ValidationReportSchema.parse(exampleValidationReport)).not.toThrow();
  });

  it("rejects an unknown promotionRecommendation", () => {
    const invalid = { ...exampleValidationReport, promotionRecommendation: "MAYBE" };
    expect(ValidationReportSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an unknown evidenceGrade", () => {
    const invalid = { ...exampleValidationReport, evidenceGrade: "S" };
    expect(ValidationReportSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects independentOfCreator: false", () => {
    const invalid = { ...exampleValidationReport, independentOfCreator: false };
    expect(ValidationReportSchema.safeParse(invalid).success).toBe(false);
  });
});
