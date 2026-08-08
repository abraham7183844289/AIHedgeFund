import { numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organisations } from "./identity.js";
import { agentRoleEnum, jobStatusEnum } from "./enums.js";

/**
 * Spec section 14.4 lists `campaigns`/`campaign_briefs` as separate tables;
 * the milestone list only asks for `campaigns`, so the brief content
 * (section 7.1 orchestrator inputs: allowed markets/symbols/timeframes,
 * budget, approval policy) is folded directly into this table rather than
 * split out. `status` has no spec-given enum (WorkflowState governs
 * strategy-version lifecycle, not campaign lifecycle) so it stays a plain
 * text column pending a later phase's campaign state machine.
 */
export const campaigns = pgTable("campaigns", {
  id: uuid("id").primaryKey(),
  organisationId: uuid("organisation_id")
    .notNull()
    .references(() => organisations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  brief: text("brief").notNull(),
  allowedMarkets: text("allowed_markets").array().notNull(),
  allowedSymbols: text("allowed_symbols").array().notNull(),
  allowedTimeframes: text("allowed_timeframes").array().notNull(),
  budgetUsd: numeric("budget_usd", { precision: 12, scale: 2 }).notNull(),
  approvalPolicyVersion: text("approval_policy_version").notNull(),
  status: text("status").notNull().default("ACTIVE"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * research_tasks is the persisted parent of an AgentTask (@arf-os/contracts)
 * — AgentTaskSchema.researchTaskId points back here. No field-level shape
 * is given in the spec (section 14.4 names the table only); designed from
 * the same section 7.1/14.9 prose used to design AgentTaskSchema in Phase 1.
 */
export const researchTasks = pgTable("research_tasks", {
  id: uuid("id").primaryKey(),
  campaignId: uuid("campaign_id")
    .notNull()
    .references(() => campaigns.id, { onDelete: "cascade" }),
  role: agentRoleEnum("role").notNull(),
  status: jobStatusEnum("status").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});
