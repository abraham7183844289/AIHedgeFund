import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { strategyVersions } from "./strategy.js";
import { committeeDecisionOutcomeEnum, workflowStateEnum } from "./enums.js";

/**
 * Mirrors @arf-os/contracts' CommitteeDecisionSchema (which embeds the
 * spec-concrete state-transition record, section 5.1) field-for-field.
 * `policyVersion` is a plain uuid without a FK — `policy_versions` is not
 * part of this milestone's DB table list (spec section 14.4 has it under
 * "Decisions and governance" but CLAUDE_CODE_BUILD_PROMPT.md's milestone
 * scope omits it).
 */
export const committeeDecisions = pgTable("committee_decisions", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  outcome: committeeDecisionOutcomeEnum("outcome").notNull(),
  fromState: workflowStateEnum("from_state").notNull(),
  toState: workflowStateEnum("to_state").notNull(),
  decision: text("decision").notNull(),
  reasonCodes: text("reason_codes").array().notNull(),
  freeTextSummary: text("free_text_summary").notNull(),
  evidenceIds: uuid("evidence_ids").array().notNull().default([]),
  policyVersion: uuid("policy_version").notNull(),
  actorType: text("actor_type").notNull(),
  actorId: text("actor_id").notNull(),
  humanOverride: boolean("human_override").notNull(),
  overrideReason: text("override_reason"),
  conditions: text("conditions").array().notNull().default([]),
  reviewDate: timestamp("review_date", { withTimezone: true }),
  requiredEvidence: text("required_evidence").array().notNull().default([]),
  signedAcknowledgement: boolean("signed_acknowledgement").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The generic per-transition record CLAUDE.md section 10 requires
 * ("decision record generation") for every packages/workflow transition —
 * not just the formal three-way committee gate (committee_decisions,
 * above). Mirrors @arf-os/contracts' StateTransitionSchema (spec section
 * 5.1) field-for-field; that contract's own doc comment has said since
 * Phase 1 that it "underlies packages/workflow (a later phase)." Like
 * committee_decisions, `policyVersion` is a plain uuid without a FK —
 * `policy_versions` is not part of this milestone's DB table list.
 */
export const workflowTransitions = pgTable("workflow_transitions", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  fromState: workflowStateEnum("from_state").notNull(),
  toState: workflowStateEnum("to_state").notNull(),
  decision: text("decision").notNull(),
  reasonCodes: text("reason_codes").array().notNull(),
  freeTextSummary: text("free_text_summary").notNull(),
  evidenceIds: uuid("evidence_ids").array().notNull().default([]),
  policyVersion: uuid("policy_version").notNull(),
  actorType: text("actor_type").notNull(),
  actorId: text("actor_id").notNull(),
  humanOverride: boolean("human_override").notNull(),
  overrideReason: text("override_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Exact fields from CLAUDE.md section 9.4: actor, action, aggregate, prior
 * state summary, new state summary, reason, timestamp, trace ID. Category
 * list (authentication, protected-data access, source changes, state
 * transitions, policy changes, prompt promotions, human overrides, report
 * uploads, webhook-token changes, export actions — spec section 17.4) is
 * documented in the README rather than enforced as a DB enum, matching how
 * DomainEvent.eventType was treated in Phase 1: append-only, open action
 * string, never updated.
 */
export const auditEvents = pgTable("audit_events", {
  id: uuid("id").primaryKey(),
  actorType: text("actor_type").notNull(),
  actorId: text("actor_id").notNull(),
  action: text("action").notNull(),
  aggregateType: text("aggregate_type").notNull(),
  aggregateId: uuid("aggregate_id").notNull(),
  priorStateSummary: jsonb("prior_state_summary"),
  newStateSummary: jsonb("new_state_summary"),
  reason: text("reason"),
  traceId: text("trace_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
