import { z } from "zod";
import { CommitteeDecisionIdSchema, StrategyVersionIdSchema } from "../ids.js";
import { StateTransitionSchema } from "./state-transition.js";

export const COMMITTEE_DECISION_SCHEMA_VERSION = "1.0.0";

/**
 * CLAUDE_CODE_BUILD_PROMPT.md line 36 scopes committee decisions to exactly
 * three outcomes for this milestone (a narrower set than the Validator's
 * five-way PromotionRecommendation).
 */
export const CommitteeDecisionOutcomeSchema = z.enum([
  "REJECT",
  "REWORK_WITH_NEW_VERSION",
  "PAPER_APPROVED",
]);
export type CommitteeDecisionOutcome = z.infer<typeof CommitteeDecisionOutcomeSchema>;

/**
 * Combines the concrete decision-form fields (spec section 15.14: decision,
 * reason codes, conditions, review date, required evidence, human override,
 * signed acknowledgement) with the generic state-transition record (section
 * 5.1) every lifecycle decision rides on.
 */
export const CommitteeDecisionSchema = z.object({
  schemaVersion: z.literal(COMMITTEE_DECISION_SCHEMA_VERSION),
  committeeDecisionId: CommitteeDecisionIdSchema,
  strategyVersionId: StrategyVersionIdSchema,
  outcome: CommitteeDecisionOutcomeSchema,
  transition: StateTransitionSchema,
  conditions: z.array(z.string().min(1)),
  reviewDate: z.string().datetime().nullable(),
  requiredEvidence: z.array(z.string().min(1)),
  signedAcknowledgement: z.boolean(),
});

export type CommitteeDecision = z.infer<typeof CommitteeDecisionSchema>;

export const exampleCommitteeDecision = {
  schemaVersion: COMMITTEE_DECISION_SCHEMA_VERSION,
  committeeDecisionId: "018f4b3a-6e3a-7c4e-9b1a-000000000040",
  strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000030",
  outcome: "PAPER_APPROVED",
  transition: {
    schemaVersion: "1.0.0",
    fromState: "PAPER_APPROVAL_REVIEW",
    toState: "PAPER_APPROVED",
    strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000030",
    decision: "PAPER_APPROVED",
    reasonCodes: ["EVIDENCE_COMPLETE", "PARITY_PASS"],
    freeTextSummary: "All mandatory evidence present, parity passed, no unresolved hard failures.",
    evidenceIds: ["018f4b3a-6e3a-7c4e-9b1a-000000000031"],
    policyVersion: "018f4b3a-6e3a-7c4e-9b1a-000000000032",
    actorType: "USER",
    actorId: "user_kleinmanabraham",
    createdAt: "2026-08-07T12:00:00Z",
    humanOverride: false,
  },
  conditions: ["Re-verify if commission model changes"],
  reviewDate: "2026-11-07T00:00:00Z",
  requiredEvidence: [],
  signedAcknowledgement: true,
} satisfies z.input<typeof CommitteeDecisionSchema>;
