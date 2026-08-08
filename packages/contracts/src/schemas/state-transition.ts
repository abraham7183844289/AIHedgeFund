import { z } from "zod";
import { PolicyVersionIdSchema, StrategyVersionIdSchema } from "../ids.js";
import { WorkflowStateSchema } from "../enums.js";

export const STATE_TRANSITION_SCHEMA_VERSION = "1.0.0";

/**
 * Spec section 5.1 — the generic record required for every lifecycle
 * transition. Underlies packages/workflow (a later phase) and is embedded in
 * CommitteeDecision.
 */
export const StateTransitionSchema = z
  .object({
    schemaVersion: z.literal(STATE_TRANSITION_SCHEMA_VERSION),
    fromState: WorkflowStateSchema,
    toState: WorkflowStateSchema,
    strategyVersionId: StrategyVersionIdSchema,
    decision: z.string().min(1),
    reasonCodes: z.array(z.string().min(1)),
    freeTextSummary: z.string().min(1),
    evidenceIds: z.array(z.string().uuid()),
    policyVersion: PolicyVersionIdSchema,
    actorType: z.enum(["USER", "AGENT", "SYSTEM"]),
    actorId: z.string().min(1),
    createdAt: z.string().datetime(),
    humanOverride: z.boolean(),
    overrideReason: z.string().min(1).optional(),
  })
  .refine((value) => !value.humanOverride || value.overrideReason !== undefined, {
    message: "overrideReason is required when humanOverride is true",
    path: ["overrideReason"],
  });

export type StateTransition = z.infer<typeof StateTransitionSchema>;

export const exampleStateTransition = {
  schemaVersion: STATE_TRANSITION_SCHEMA_VERSION,
  fromState: "TRADINGVIEW_VERIFICATION",
  toState: "PAPER_APPROVAL_REVIEW",
  strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000030",
  decision: "ADVANCE",
  reasonCodes: ["PARITY_PASS"],
  freeTextSummary: "TradingView parity report passed with no divergence.",
  evidenceIds: ["018f4b3a-6e3a-7c4e-9b1a-000000000031"],
  policyVersion: "018f4b3a-6e3a-7c4e-9b1a-000000000032",
  actorType: "SYSTEM",
  actorId: "workflow-engine",
  createdAt: "2026-08-07T12:00:00Z",
  humanOverride: false,
} satisfies z.input<typeof StateTransitionSchema>;
