import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organisations } from "./identity.js";

/**
 * Spec section 7.11's Portfolio Researcher, scoped to what's computable
 * without capacity/exposure data this build doesn't have: return
 * correlation (packages/metrics' computeEquityCorrelation) and symbol
 * concentration (computeConcentration) across a chosen set of strategy
 * versions. Signal/exposure overlap, capacity assumptions, stress tests,
 * risk-budget proposals, and redundancy analysis are explicitly deferred
 * -- see apps/api's README. Organisation-scoped directly (not derived by
 * walking strategy_version -> strategy) since a snapshot spans multiple
 * strategies and must never mix strategies across organisations.
 *
 * `strategyVersionIds`/`correlationMatrix`/`symbolConcentration` are
 * JSONB rather than normalised join tables: a snapshot is a single
 * point-in-time computed artefact (same category as `metric_snapshots`,
 * `parity_reports`), never queried by "find snapshots containing strategy
 * X" in this build -- if that access pattern is ever needed, normalise
 * then.
 */
export const portfolioSnapshots = pgTable("portfolio_snapshots", {
  id: uuid("id").primaryKey(),
  organisationId: uuid("organisation_id")
    .notNull()
    .references(() => organisations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  strategyVersionIds: uuid("strategy_version_ids").array().notNull(),
  correlationMatrix: jsonb("correlation_matrix").notNull(),
  symbolConcentration: jsonb("symbol_concentration").notNull(),
  generatedByUserId: uuid("generated_by_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
