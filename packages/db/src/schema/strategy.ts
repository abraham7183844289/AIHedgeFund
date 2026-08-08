import { boolean, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { campaigns } from "./research.js";
import { organisations } from "./identity.js";
import { approvalStatusEnum } from "./enums.js";

/**
 * Spec section 14.5: "Strategy — Represents the conceptual lineage. It has
 * many immutable versions." No "current version" pointer is mandated by
 * the spec; deriving the current/latest version is left to a query
 * (highest version_number) rather than a denormalised FK, both to avoid a
 * strategies <-> strategy_versions circular reference and because
 * maintaining that pointer is workflow-transition logic that belongs to
 * packages/workflow (a later phase), not to the schema itself.
 */
export const strategies = pgTable("strategies", {
  id: uuid("id").primaryKey(),
  organisationId: uuid("organisation_id")
    .notNull()
    .references(() => organisations.id, { onDelete: "cascade" }),
  campaignId: uuid("campaign_id")
    .notNull()
    .references(() => campaigns.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Exact columns from spec section 14.5's "StrategyVersion" canonical field
 * list. `created_by_agent_run_id` is stored as a plain uuid without a FK —
 * `agent_runs` is not part of this milestone's DB table list (it belongs to
 * a later phase's agent-runtime persistence), so this is a forward
 * reference by value only, not a constraint, for now.
 *
 * `status` uses spec section 1.3's approval-level enum ("a strategy can
 * RECEIVE one of these statuses" — RESEARCH_APPROVED, PAPER_APPROVED,
 * LIVE_CANDIDATE, LIVE_APPROVED, REJECTED, ARCHIVED). None of those six
 * values means "just created, not yet evaluated" — the spec's own wording
 * ("can receive") implies a version may not have one yet, so this is
 * nullable rather than forcing a synthetic value the spec never names.
 * registry.ts's createStrategyVersion leaves it null.
 */
export const strategyVersions = pgTable("strategy_versions", {
  id: uuid("id").primaryKey(),
  strategyId: uuid("strategy_id")
    .notNull()
    .references(() => strategies.id, { onDelete: "cascade" }),
  parentVersionId: uuid("parent_version_id"),
  versionNumber: integer("version_number").notNull(),
  status: approvalStatusEnum("status"),
  definitionHash: text("definition_hash").notNull(),
  pineSourceHash: text("pine_source_hash"),
  manifestHash: text("manifest_hash"),
  createdByAgentRunId: uuid("created_by_agent_run_id"),
  changeReason: text("change_reason").notNull(),
  contaminatedDatasetIds: uuid("contaminated_dataset_ids").array().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Spec section 5.2's version-branching lineage requirements: parent
 * version, change category, changed fields, evidence that motivated the
 * change, data now considered contaminated, new protected holdout
 * assignment.
 */
export const strategyLineage = pgTable("strategy_lineage", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  parentVersionId: uuid("parent_version_id").references(() => strategyVersions.id, { onDelete: "cascade" }),
  changeCategory: text("change_category").notNull(),
  changedFields: text("changed_fields").array().notNull(),
  evidenceIds: uuid("evidence_ids").array().notNull().default([]),
  contaminatedDatasetIds: uuid("contaminated_dataset_ids").array().notNull().default([]),
  protectedHoldoutAssignment: text("protected_holdout_assignment"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Wraps the Phase 1 StrategyDefinitionSchema (@arf-os/contracts) as JSONB —
 * one immutable SDL document per strategy version. The unique index is what
 * actually enforces "one" — Phase 2 documented that intent in prose but
 * never added the constraint; registry.ts's attachStrategyDefinition relies
 * on it to reject a second attachment for the same version.
 */
export const strategyDefinitions = pgTable("strategy_definitions", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  sdl: jsonb("sdl").notNull(),
  sdlHash: text("sdl_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("strategy_definitions_version_idx").on(table.strategyVersionId)]);

/**
 * Per CLAUDE.md section 9.1, Pine source bundles are large immutable
 * artefacts authoritative in object storage, not Postgres — this table
 * stores identity/hash/pointer metadata only. Deliverable filenames and
 * the metadata header fields come from spec sections 7.5 and 11.9.
 */
export const pineRevisions = pgTable("pine_revisions", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  pineVersion: integer("pine_version").notNull(),
  sourceHash: text("source_hash").notNull(),
  sourceObjectKey: text("source_object_key").notNull(),
  manifestObjectKey: text("manifest_object_key"),
  compileReportObjectKey: text("compile_report_object_key"),
  generatedByAgentRunId: uuid("generated_by_agent_run_id"),
  humanReviewed: boolean("human_reviewed").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
