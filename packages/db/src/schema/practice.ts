import { integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uuid, boolean } from "drizzle-orm/pg-core";
import { agentRoleEnum } from "./enums.js";
import { promptVersions } from "./agent-runtime.js";

/**
 * Not in @arf-os/contracts -- the spec never enumerates this set (same
 * precedent as agent-runtime.ts's promptStatusEnum). PROMOTED means the
 * challenger became the new APPROVED prompt for its role; REJECTED means
 * it stays CHALLENGER, eligible for a future revision and re-run.
 */
export const promptPromotionDecisionEnum = pgEnum("prompt_promotion_decision", ["PROMOTED", "REJECTED"]);

/**
 * Spec section 10/14.4/15.13's practice arena, scoped to what this
 * milestone can honestly build: no live model provider exists yet (see
 * @arf-os/agent-runtime's fixture-provider.ts), so a "practice run" is a
 * human or agent-supplied candidate output scored deterministically
 * against a hidden expected output -- the same "human-assisted, no
 * unattended automation" posture CLAUDE.md section 3.8 already applies to
 * TradingView verification. Not organisation-scoped: benchmark suites and
 * prompt versions are a shared, system-wide agent-runtime resource, same
 * as promptVersions itself.
 */
export const benchmarkSuites = pgTable("benchmark_suites", {
  id: uuid("id").primaryKey(),
  role: agentRoleEnum("role").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * `expectedOutput` is this milestone's stand-in for the spec's separate
 * `benchmark_hidden_labels` table (section 14.4) -- folded into the task
 * row itself rather than a second table, since nothing in this build reads
 * expected output through a different access path than the task it
 * belongs to. `isHidden` still drives whether apps/web ever renders
 * `expectedOutput` to a user before a practice run is scored.
 */
export const benchmarkTasks = pgTable("benchmark_tasks", {
  id: uuid("id").primaryKey(),
  benchmarkSuiteId: uuid("benchmark_suite_id")
    .notNull()
    .references(() => benchmarkSuites.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  taskInput: jsonb("task_input").notNull(),
  expectedOutput: jsonb("expected_output").notNull(),
  isHidden: boolean("is_hidden").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A scored attempt at one benchmark task by one prompt version. Append-only
 * (packages/db's migrations) -- a research artefact per CLAUDE.md section
 * 3.1, not a mutable job record.
 */
export const practiceRuns = pgTable("practice_runs", {
  id: uuid("id").primaryKey(),
  benchmarkTaskId: uuid("benchmark_task_id")
    .notNull()
    .references(() => benchmarkTasks.id, { onDelete: "cascade" }),
  promptVersionId: uuid("prompt_version_id")
    .notNull()
    .references(() => promptVersions.id),
  candidateOutput: jsonb("candidate_output").notNull(),
  score: numeric("score", { precision: 5, scale: 4 }).notNull(),
  matchedFields: text("matched_fields").array().notNull().default([]),
  mismatchedFields: text("mismatched_fields").array().notNull().default([]),
  runByUserId: uuid("run_by_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Spec section 10.5's human approval step, made a real, queryable decision
 * record -- append-only, like committee_decisions. `championPromptVersionId`
 * is nullable because a role can have its first-ever prompt promoted with
 * no prior champion to compare against.
 */
export const promptPromotions = pgTable("prompt_promotions", {
  id: uuid("id").primaryKey(),
  role: agentRoleEnum("role").notNull(),
  challengerPromptVersionId: uuid("challenger_prompt_version_id")
    .notNull()
    .references(() => promptVersions.id),
  championPromptVersionId: uuid("champion_prompt_version_id").references(() => promptVersions.id),
  challengerAverageScore: numeric("challenger_average_score", { precision: 5, scale: 4 }).notNull(),
  championAverageScore: numeric("champion_average_score", { precision: 5, scale: 4 }),
  sampleSize: integer("sample_size").notNull(),
  decision: promptPromotionDecisionEnum("decision").notNull(),
  decidedByUserId: uuid("decided_by_user_id").notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
});
