import { z } from "zod";
import { RobustnessTestIdSchema, StrategyVersionIdSchema, ValidationReportIdSchema } from "../ids.js";
import { EvidenceGradeSchema, PromotionRecommendationSchema } from "../enums.js";

export const VALIDATION_REPORT_SCHEMA_VERSION = "1.0.0";

/**
 * No dedicated schema exists in the spec for ValidationReport itself
 * (section 7.7 names it as a required output alongside RobustnessTest[],
 * RiskRegister, RejectionCase, PromotionRecommendation, EvidenceGrade,
 * UnresolvedQuestions[], without field-level shape). Designed from the
 * core validation test list (section 7.7), the hard-fail/soft-concern
 * conditions (sections 16.1-16.2), and the two concrete enums the spec does
 * give: PromotionRecommendation and EvidenceGrade.
 */
export const ValidationReportSchema = z.object({
  schemaVersion: z.literal(VALIDATION_REPORT_SCHEMA_VERSION),
  validationReportId: ValidationReportIdSchema,
  strategyVersionId: StrategyVersionIdSchema,
  robustnessTestIds: z.array(RobustnessTestIdSchema),
  promotionRecommendation: PromotionRecommendationSchema,
  evidenceGrade: EvidenceGradeSchema,
  hardFailures: z.array(z.string().min(1)),
  softConcerns: z.array(z.string().min(1)),
  rejectionCase: z.string().min(1),
  unresolvedQuestions: z.array(z.string()),
  independentOfCreator: z.literal(true),
  createdAt: z.string().datetime(),
});

export type ValidationReport = z.infer<typeof ValidationReportSchema>;

export const exampleValidationReport = {
  schemaVersion: VALIDATION_REPORT_SCHEMA_VERSION,
  validationReportId: "018f4b3a-6e3a-7c4e-9b1a-0000000000a0",
  strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000030",
  robustnessTestIds: ["018f4b3a-6e3a-7c4e-9b1a-0000000000a1"],
  promotionRecommendation: "REWORK_WITH_NEW_VERSION",
  evidenceGrade: "C",
  hardFailures: [],
  softConcerns: ["Out-of-sample profit factor degrades more than 30% versus in-sample."],
  rejectionCase: "If cost sensitivity is retested at 2x commission, net profit turns negative.",
  unresolvedQuestions: ["Has this been tested across a full funding-rate cycle?"],
  independentOfCreator: true,
  createdAt: "2026-08-07T12:00:00Z",
} satisfies z.input<typeof ValidationReportSchema>;
