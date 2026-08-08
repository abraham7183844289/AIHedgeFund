import { pgEnum } from "drizzle-orm/pg-core";
import {
  AgentOutputStatusSchema,
  AgentRoleSchema,
  ApprovalStatusSchema,
  CommitteeDecisionOutcomeSchema,
  EvidenceGradeSchema,
  ForwardSignalEventTypeSchema,
  ForwardTestStateSchema,
  JobStatusSchema,
  MetricNameSchema,
  MetricScopeTypeSchema,
  PaperOrderStatusSchema,
  PromotionRecommendationSchema,
  WorkflowStateSchema,
} from "@arf-os/contracts";

/**
 * Every enum here is single-sourced from @arf-os/contracts' Zod enums
 * (`.options`) rather than redefined by hand, so the DB and the API/agent
 * contracts can never silently drift apart on allowed values. `.options`'
 * compiled type is a plain `string[]`, not the literal tuple pgEnum wants
 * (drizzle needs a `[string, ...string[]]` to prove non-emptiness at the
 * type level) — the cast below just restores that guarantee; the runtime
 * values are unchanged and still traced back to the Zod schema.
 */
function pgEnumValues<T extends string>(options: readonly T[]): [T, ...T[]] {
  return options as [T, ...T[]];
}

export const workflowStateEnum = pgEnum("workflow_state", pgEnumValues(WorkflowStateSchema.options));
export const jobStatusEnum = pgEnum("job_status", pgEnumValues(JobStatusSchema.options));
export const promotionRecommendationEnum = pgEnum(
  "promotion_recommendation",
  pgEnumValues(PromotionRecommendationSchema.options),
);
export const evidenceGradeEnum = pgEnum("evidence_grade", pgEnumValues(EvidenceGradeSchema.options));
export const approvalStatusEnum = pgEnum(
  "approval_status",
  pgEnumValues(ApprovalStatusSchema.options),
);
export const agentRoleEnum = pgEnum("agent_role", pgEnumValues(AgentRoleSchema.options));
export const agentOutputStatusEnum = pgEnum(
  "agent_output_status",
  pgEnumValues(AgentOutputStatusSchema.options),
);
export const metricNameEnum = pgEnum("metric_name", pgEnumValues(MetricNameSchema.options));
export const metricScopeTypeEnum = pgEnum(
  "metric_scope_type",
  pgEnumValues(MetricScopeTypeSchema.options),
);
export const committeeDecisionOutcomeEnum = pgEnum(
  "committee_decision_outcome",
  pgEnumValues(CommitteeDecisionOutcomeSchema.options),
);

/**
 * Not in @arf-os/contracts — membership roles are a packages/db-only
 * concern (no agent or API contract references them yet). The spec's full
 * model has a separate `roles` table (section 14.4); the milestone DB list
 * only asks for `memberships`, so this stays a simple enum column.
 */
export const membershipRoleEnum = pgEnum("membership_role", ["OWNER", "ADMIN", "MEMBER"]);

export const parityStatusEnum = pgEnum("parity_status", ["PASS", "WARN", "FAIL", "INSUFFICIENT_DATA"]);

export const uploadParseStatusEnum = pgEnum("upload_parse_status", [
  "PENDING",
  "PARSED",
  "REJECTED",
]);

export const forwardTestStateEnum = pgEnum("forward_test_state", pgEnumValues(ForwardTestStateSchema.options));
export const paperOrderStatusEnum = pgEnum("paper_order_status", pgEnumValues(PaperOrderStatusSchema.options));
export const forwardSignalEventTypeEnum = pgEnum(
  "forward_signal_event_type",
  pgEnumValues(ForwardSignalEventTypeSchema.options),
);
export const signalEventStatusEnum = pgEnum("signal_event_status", ["RECEIVED", "REJECTED", "PROCESSED"]);

export const artefactKindEnum = pgEnum("artefact_kind", [
  "SOURCE",
  "MANIFEST",
  "BACKTEST_REPORT",
  "TRADINGVIEW_VERIFICATION",
  "VALIDATION_REPORT",
  "FORWARD_REPORT",
  "DECISION_MEMO",
]);
