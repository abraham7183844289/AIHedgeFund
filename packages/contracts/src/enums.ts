import { z } from "zod";

/**
 * Milestone-scoped lifecycle states (CLAUDE.md section "Workflow states for this
 * milestone"). The product spec's full diagram has more granular states
 * (CompileCheck, BasicBacktest, SegmentedBacktest, RobustnessValidation,
 * FinalReview, Archived, ...) — deliberately deferred to a later ADR when
 * packages/workflow is built, per user decision.
 */
export const WorkflowStateSchema = z.enum([
  "CAMPAIGN_BACKLOG",
  "IDEA_RESEARCH",
  "HYPOTHESIS_DRAFT",
  "PINE_DEVELOPMENT",
  "TRADINGVIEW_VERIFICATION",
  "PAPER_APPROVAL_REVIEW",
  "PAPER_APPROVED",
  "REJECTED",
  "BLOCKED",
]);
export type WorkflowState = z.infer<typeof WorkflowStateSchema>;

/** Spec section 14.9 job status set. */
export const JobStatusSchema = z.enum([
  "QUEUED",
  "RUNNING",
  "WAITING_EXTERNAL",
  "SUCCEEDED",
  "FAILED_RETRYABLE",
  "FAILED_TERMINAL",
  "CANCELLED",
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

/** Spec section 7.7 promotion recommendation enum. */
export const PromotionRecommendationSchema = z.enum([
  "REJECT",
  "REWORK_WITH_NEW_VERSION",
  "PAPER_TEST",
  "RESEARCH_APPROVE",
  "INSUFFICIENT_EVIDENCE",
]);
export type PromotionRecommendation = z.infer<typeof PromotionRecommendationSchema>;

/** Spec section 16.3 evidence grade enum. */
export const EvidenceGradeSchema = z.enum(["A", "B", "C", "D", "F"]);
export type EvidenceGrade = z.infer<typeof EvidenceGradeSchema>;

/** Spec section 7.8 forward-test deployment state enum. */
export const ForwardTestStateSchema = z.enum([
  "PLANNED",
  "CONFIGURING",
  "ACTIVE",
  "PAUSED",
  "DEGRADED",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
]);
export type ForwardTestState = z.infer<typeof ForwardTestStateSchema>;

/** Spec section 1.3 strategy approval-status enum. */
export const ApprovalStatusSchema = z.enum([
  "RESEARCH_APPROVED",
  "PAPER_APPROVED",
  "LIVE_CANDIDATE",
  "LIVE_APPROVED",
  "REJECTED",
  "ARCHIVED",
]);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

/** Spec section 7 agent role/lane enum. */
export const AgentRoleSchema = z.enum([
  "CHIEF_RESEARCH_ORCHESTRATOR",
  "IDEA_SCOUT",
  "INDICATOR_RESEARCHER",
  "STRATEGY_ARCHITECT",
  "PINE_ENGINEER",
  "BACKTEST_ENGINEER",
  "ROBUSTNESS_VALIDATOR",
  "FORWARD_TEST_OPERATOR",
  "STRATEGY_JUDGE",
  "DATA_INTEGRITY_ANALYST",
  "PORTFOLIO_RESEARCHER",
]);
export type AgentRole = z.infer<typeof AgentRoleSchema>;

/** Spec section 6.2 agent-output status enum. */
export const AgentOutputStatusSchema = z.enum(["COMPLETE", "BLOCKED", "FAILED"]);
export type AgentOutputStatus = z.infer<typeof AgentOutputStatusSchema>;

/** Spec section 8 handoff status enum (mirrors agent-output status at the envelope level). */
export const HandoffStatusSchema = z.enum(["COMPLETE", "BLOCKED", "FAILED"]);
export type HandoffStatus = z.infer<typeof HandoffStatusSchema>;
