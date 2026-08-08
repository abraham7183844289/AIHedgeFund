import { boolean, integer, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { strategyVersions } from "./strategy.js";
import { users } from "./identity.js";
import {
  evidenceGradeEnum,
  jobStatusEnum,
  metricNameEnum,
  metricScopeTypeEnum,
  parityStatusEnum,
  promotionRecommendationEnum,
} from "./enums.js";

/**
 * Exact columns from spec section 14.5's "BacktestRun" canonical field
 * list. Metrics are deliberately NOT columns here — the spec explicitly
 * warns against one wide table; metric_snapshots is the versioned read
 * model.
 */
export const backtestRuns = pgTable("backtest_runs", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  runnerType: text("runner_type").notNull(),
  runnerVersion: text("runner_version").notNull(),
  datasetVersionId: text("dataset_version_id").notNull(),
  symbolId: text("symbol_id").notNull(),
  timeframe: text("timeframe").notNull(),
  segmentId: text("segment_id"),
  parameterSetId: text("parameter_set_id").notNull(),
  costModel: jsonb("cost_model").notNull(),
  executionModel: jsonb("execution_model").notNull(),
  status: jobStatusEnum("status").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  sourceHash: text("source_hash").notNull(),
  environmentHash: text("environment_hash").notNull(),
  randomSeed: integer("random_seed"),
  errorCode: text("error_code"),
  artefactPrefix: text("artefact_prefix").notNull(),
  /**
   * Not in spec section 14.5's canonical field list. Added in Phase 13
   * so CLAUDE.md section 3.4's "creator cannot be sole validator" is a
   * real, checkable fact rather than only a documented convention --
   * @arf-os/validation's role-separation check compares this against
   * the validating user. Nullable: a run triggered by a background
   * worker (no human actor) legitimately has none.
   */
  triggeredByUserId: uuid("triggered_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Columns from the Trade table UI spec (section 15.7): trade id, segment,
 * direction, entry/exit time+price, quantity, gross/net P&L, fees, MAE/MFE
 * (nullable — not always available), entry/exit reason, runner, parity
 * status.
 */
export const trades = pgTable("trades", {
  id: uuid("id").primaryKey(),
  backtestRunId: uuid("backtest_run_id")
    .notNull()
    .references(() => backtestRuns.id, { onDelete: "cascade" }),
  segment: text("segment"),
  direction: text("direction").notNull(),
  entryTime: timestamp("entry_time", { withTimezone: true }).notNull(),
  exitTime: timestamp("exit_time", { withTimezone: true }),
  entryPrice: numeric("entry_price", { precision: 20, scale: 8 }).notNull(),
  exitPrice: numeric("exit_price", { precision: 20, scale: 8 }),
  quantity: numeric("quantity", { precision: 20, scale: 8 }).notNull(),
  grossPnl: numeric("gross_pnl", { precision: 20, scale: 8 }),
  fees: numeric("fees", { precision: 20, scale: 8 }).notNull().default("0"),
  netPnl: numeric("net_pnl", { precision: 20, scale: 8 }),
  mae: numeric("mae", { precision: 20, scale: 8 }),
  mfe: numeric("mfe", { precision: 20, scale: 8 }),
  entryReason: text("entry_reason"),
  exitReason: text("exit_reason"),
  runner: text("runner").notNull(),
  parityStatus: parityStatusEnum("parity_status"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const equityPoints = pgTable("equity_points", {
  id: uuid("id").primaryKey(),
  backtestRunId: uuid("backtest_run_id")
    .notNull()
    .references(() => backtestRuns.id, { onDelete: "cascade" }),
  barTime: timestamp("bar_time", { withTimezone: true }).notNull(),
  equityValue: numeric("equity_value", { precision: 20, scale: 8 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const drawdownPoints = pgTable("drawdown_points", {
  id: uuid("id").primaryKey(),
  backtestRunId: uuid("backtest_run_id")
    .notNull()
    .references(() => backtestRuns.id, { onDelete: "cascade" }),
  barTime: timestamp("bar_time", { withTimezone: true }).notNull(),
  drawdownValue: numeric("drawdown_value", { precision: 20, scale: 8 }).notNull(),
  drawdownPct: numeric("drawdown_pct", { precision: 7, scale: 4 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Exact columns from spec section 14.5's "MetricSnapshot" list. Mirrors
 * @arf-os/contracts' MetricSnapshotSchema field-for-field.
 */
export const metricSnapshots = pgTable("metric_snapshots", {
  id: uuid("id").primaryKey(),
  metricName: metricNameEnum("metric_name").notNull(),
  value: numeric("value", { precision: 20, scale: 8 }).notNull(),
  unit: text("unit").notNull(),
  calculationVersion: text("calculation_version").notNull(),
  scopeType: metricScopeTypeEnum("scope_type").notNull(),
  scopeId: text("scope_id").notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Columns from the parity-check field set (spec section 13.4): closed-trade
 * count, entry/exit timestamps, direction, entry/exit price, quantity, net
 * P&L, commission, max drawdown, total return — paired local vs.
 * TradingView-reported values, plus the first-divergence rule from section
 * 15 ("report the first divergence, not only aggregate metric
 * differences").
 */
export const parityReports = pgTable("parity_reports", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  backtestRunId: uuid("backtest_run_id").references(() => backtestRuns.id),
  status: parityStatusEnum("status").notNull(),
  closedTradeCountLocal: integer("closed_trade_count_local").notNull(),
  closedTradeCountReported: integer("closed_trade_count_reported"),
  netProfitLocal: numeric("net_profit_local", { precision: 20, scale: 8 }).notNull(),
  netProfitReported: numeric("net_profit_reported", { precision: 20, scale: 8 }),
  commissionLocal: numeric("commission_local", { precision: 20, scale: 8 }),
  commissionReported: numeric("commission_reported", { precision: 20, scale: 8 }),
  maxDrawdownLocal: numeric("max_drawdown_local", { precision: 20, scale: 8 }),
  maxDrawdownReported: numeric("max_drawdown_reported", { precision: 20, scale: 8 }),
  totalReturnPctLocal: numeric("total_return_pct_local", { precision: 9, scale: 4 }),
  totalReturnPctReported: numeric("total_return_pct_reported", { precision: 9, scale: 4 }),
  firstTradeMatches: boolean("first_trade_matches"),
  lastTradeMatches: boolean("last_trade_matches"),
  firstDivergence: text("first_divergence"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Mirrors @arf-os/contracts' ValidationReportSchema (Phase 1) field-for-
 * field. `robustnessTestIds` stays an empty-array-capable column with no
 * backing `robustness_tests` table yet -- the spec's robustness test
 * types (Monte Carlo, neighbourhood survival, parameter heatmaps) need
 * simulation infrastructure this phase doesn't build (see
 * @arf-os/validation's README). `independentOfCreator` is NOT NULL,
 * defaulting to true and enforced at true by the application layer
 * (createValidationReport) -- CLAUDE.md section 3.4's "creator cannot be
 * sole validator" as a real constraint, not just a naming convention.
 */
export const validationReports = pgTable("validation_reports", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  validatorUserId: uuid("validator_user_id")
    .notNull()
    .references(() => users.id),
  robustnessTestIds: uuid("robustness_test_ids").array().notNull().default([]),
  promotionRecommendation: promotionRecommendationEnum("promotion_recommendation").notNull(),
  evidenceGrade: evidenceGradeEnum("evidence_grade").notNull(),
  hardFailures: text("hard_failures").array().notNull().default([]),
  softConcerns: text("soft_concerns").array().notNull().default([]),
  rejectionCase: text("rejection_case").notNull(),
  unresolvedQuestions: text("unresolved_questions").array().notNull().default([]),
  independentOfCreator: boolean("independent_of_creator").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
