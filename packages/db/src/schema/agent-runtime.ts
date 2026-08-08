import { integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { campaigns, researchTasks } from "./research.js";
import { strategies, strategyVersions } from "./strategy.js";
import { agentOutputStatusEnum, agentRoleEnum } from "./enums.js";

/**
 * Not part of the milestone's original 23-table list (packages/db's own
 * README) — CLAUDE.md section 27 item 7 ("Agent-run storage and structured
 * handoffs") calls for these regardless, so they're added now rather than
 * treated as out of scope. `status` is a genuinely new closed set this
 * package defines (the spec never enumerates prompt lifecycle states),
 * unlike most other enums in this schema which are sourced from
 * @arf-os/contracts.
 */
export const promptStatusEnum = pgEnum("prompt_status", [
  "DRAFT",
  "CHALLENGER",
  "APPROVED",
  "DEPRECATED",
]);

/**
 * Spec section 11.2's exact field list: role, semantic version, content
 * hash, status, benchmark score, approved by, approved at. Not
 * organisation-scoped — prompts are a system-wide agent-runtime resource,
 * not owned by any single organisation, so nothing cascades into or out of
 * this table from the organisation-purge chain.
 */
export const promptVersions = pgTable("prompt_versions", {
  id: uuid("id").primaryKey(),
  role: agentRoleEnum("role").notNull(),
  semanticVersion: text("semantic_version").notNull(),
  contentHash: text("content_hash").notNull(),
  promptText: text("prompt_text").notNull(),
  status: promptStatusEnum("status").notNull().default("DRAFT"),
  benchmarkScore: numeric("benchmark_score", { precision: 7, scale: 4 }),
  approvedByUserId: uuid("approved_by_user_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Mirrors @arf-os/contracts' AgentOutputSchema (Phase 1) field-for-field —
 * this is the persisted form of what an agent run actually produced.
 * `rawProviderOutputObjectKey` implements CLAUDE.md section 11.3's
 * "preserve raw provider output in protected diagnostics storage" —
 * pointer only, per section 9.1's object-storage-for-large-artefacts rule.
 */
export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").primaryKey(),
  researchTaskId: uuid("research_task_id")
    .notNull()
    .references(() => researchTasks.id, { onDelete: "cascade" }),
  role: agentRoleEnum("role").notNull(),
  promptVersionId: uuid("prompt_version_id")
    .notNull()
    .references(() => promptVersions.id),
  status: agentOutputStatusEnum("status").notNull(),
  payload: jsonb("payload"),
  summary: text("summary").notNull(),
  assumptions: text("assumptions").array().notNull().default([]),
  unknowns: text("unknowns").array().notNull().default([]),
  confidence: numeric("confidence", { precision: 4, scale: 3 }),
  sources: jsonb("sources"),
  rejectedAlternatives: text("rejected_alternatives").array().notNull().default([]),
  blockedReason: text("blocked_reason"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 4 }).notNull().default("0"),
  tokensUsed: integer("tokens_used").notNull().default(0),
  rawProviderOutputObjectKey: text("raw_provider_output_object_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Mirrors @arf-os/contracts' HandoffSchema (Phase 1, spec section 8's
 * fully-specified envelope) field-for-field. `fromAgentId`/`promptVersion`
 * from the contract become real FKs here (fromAgentRunId, promptVersionId)
 * now that agent_runs and prompt_versions actually exist to reference.
 */
export const handoffs = pgTable("handoffs", {
  id: uuid("id").primaryKey(),
  campaignId: uuid("campaign_id")
    .notNull()
    .references(() => campaigns.id, { onDelete: "cascade" }),
  strategyId: uuid("strategy_id").references(() => strategies.id, { onDelete: "cascade" }),
  strategyVersionId: uuid("strategy_version_id").references(() => strategyVersions.id, {
    onDelete: "cascade",
  }),
  fromAgentRole: agentRoleEnum("from_agent_role").notNull(),
  fromAgentRunId: uuid("from_agent_run_id")
    .notNull()
    .references(() => agentRuns.id),
  promptVersionId: uuid("prompt_version_id")
    .notNull()
    .references(() => promptVersions.id),
  toRole: agentRoleEnum("to_role").notNull(),
  researchTaskId: uuid("research_task_id")
    .notNull()
    .references(() => researchTasks.id, { onDelete: "cascade" }),
  status: agentOutputStatusEnum("status").notNull(),
  summary: text("summary").notNull(),
  assumptions: text("assumptions").array().notNull().default([]),
  unknowns: text("unknowns").array().notNull().default([]),
  riskFlags: text("risk_flags").array().notNull().default([]),
  artefactIds: uuid("artefact_ids").array().notNull().default([]),
  evidenceIds: uuid("evidence_ids").array().notNull().default([]),
  requestedAction: text("requested_action").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Spec section 7.2's Idea Card field list, mirrors @arf-os/contracts'
 * IdeaCardSchema. Not organisation-scoped directly — scoped via campaignId,
 * same pattern as strategies.
 */
export const ideaCards = pgTable("idea_cards", {
  id: uuid("id").primaryKey(),
  campaignId: uuid("campaign_id")
    .notNull()
    .references(() => campaigns.id, { onDelete: "cascade" }),
  createdByAgentRunId: uuid("created_by_agent_run_id").references(() => agentRuns.id),
  title: text("title").notNull(),
  hypothesis: text("hypothesis").notNull(),
  sourceSummary: text("source_summary").notNull(),
  sourceLinks: jsonb("source_links").notNull().default([]),
  marketMechanism: text("market_mechanism").notNull(),
  expectedDirection: text("expected_direction").notNull(),
  targetAssets: text("target_assets").array().notNull(),
  targetTimeframes: text("target_timeframes").array().notNull(),
  expectedRegime: text("expected_regime").notNull(),
  failureRegime: text("failure_regime").notNull(),
  requiredInputs: text("required_inputs").array().notNull().default([]),
  pineFeasibility: text("pine_feasibility").notNull(),
  expectedTradeFrequency: text("expected_trade_frequency").notNull(),
  cheapestFalsificationTest: text("cheapest_falsification_test").notNull(),
  noveltyScore: numeric("novelty_score", { precision: 3, scale: 2 }).notNull(),
  evidenceStrength: text("evidence_strength").notNull(),
  similarInternalStrategies: text("similar_internal_strategies").array().notNull().default([]),
  risks: text("risks").array().notNull().default([]),
  recommendation: text("recommendation").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
