import { bigint, boolean, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { strategyVersions } from "./strategy.js";
import { backtestRuns } from "./testing.js";
import { users } from "./identity.js";
import { artefactKindEnum, parityStatusEnum, uploadParseStatusEnum } from "./enums.js";

/**
 * From the object-store path convention (spec section 14.7):
 * orgs/{orgId}/campaigns/{campaignId}/strategies/{strategyId}/versions/{versionId}/
 *   source/ manifests/ backtests/{runId}/ tradingview-verification/{verificationId}/
 *   validation/{reportId}/ forward/{deploymentId}/ decisions/{decisionId}/
 * This table is the Postgres-side index over those object-storage paths —
 * Postgres holds identity/checksum metadata, the object itself lives in
 * object storage per CLAUDE.md section 9.1.
 */
export const artefacts = pgTable("artefacts", {
  id: uuid("id").primaryKey(),
  kind: artefactKindEnum("kind").notNull(),
  objectKey: text("object_key").notNull(),
  checksum: text("checksum").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  strategyVersionId: uuid("strategy_version_id").references(() => strategyVersions.id, {
    onDelete: "cascade",
  }),
  backtestRunId: uuid("backtest_run_id").references(() => backtestRuns.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("artefacts_object_key_idx").on(table.objectKey)]);

/**
 * No dedicated DB table is given in spec section 14.4 (only the object path
 * and API routes). Designed from the verification workflow (section 13.2)
 * and the Verification Upload screen's required fields (section 15.10):
 * strategy version, Pine hash, symbol, timeframe, settings, report types.
 * `status` has no spec-given enum, kept as plain text pending a later
 * phase's verification state machine.
 */
export const tradingviewVerifications = pgTable("tradingview_verifications", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  pineHash: text("pine_hash").notNull(),
  symbol: text("symbol").notNull(),
  timeframe: text("timeframe").notNull(),
  settingsSnapshot: jsonb("settings_snapshot").notNull(),
  status: text("status").notNull().default("PENDING"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * No dedicated DB table is given in spec section 14.4 beyond the audit
 * category "Report uploads" (section 17.4) and the upload-completion API
 * route (section 15). Designed from the TradingView report ingestion rules
 * (CLAUDE.md section 15): allowed file type, size, checksum, uploader
 * identity, parser warnings, never guess an unknown column.
 */
export const reportUploads = pgTable("report_uploads", {
  id: uuid("id").primaryKey(),
  tradingviewVerificationId: uuid("tradingview_verification_id")
    .notNull()
    .references(() => tradingviewVerifications.id, { onDelete: "cascade" }),
  fileType: text("file_type").notNull(),
  checksum: text("checksum").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  objectKey: text("object_key").notNull(),
  uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id),
  parseStatus: uploadParseStatusEnum("parse_status").notNull().default("PENDING"),
  parseWarnings: text("parse_warnings").array().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Columns from the parity-check field set (spec section 13.4): closed-trade
 * count, entry/exit timestamps, direction, entry/exit price, quantity, net
 * P&L, commission, max drawdown, total return — paired local vs.
 * TradingView-reported values, plus the first-divergence rule from
 * CLAUDE.md section 15.3 ("report the first divergence, not only aggregate
 * metric differences"). Relocated here from schema/testing.ts in Phase 14
 * (packages/tradingview's parity.ts is the actual computation) — no column
 * changes to the fields that already shipped in Phase 13, so this move
 * needs a migration only for the two new columns below, not a table
 * rename. `toleranceVersion` mirrors @arf-os/validation's policyVersion
 * pattern (CLAUDE.md section 13.4: "Tolerance policies are versioned").
 * `tradingviewVerificationId` links back to the verification task that
 * produced this report; nullable because a parity report is meaningful
 * evidence even if the originating verification task record is later
 * pruned, and to allow future non-verification-task parity sources.
 */
export const parityReports = pgTable("parity_reports", {
  id: uuid("id").primaryKey(),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  backtestRunId: uuid("backtest_run_id").references(() => backtestRuns.id),
  tradingviewVerificationId: uuid("tradingview_verification_id").references(() => tradingviewVerifications.id),
  status: parityStatusEnum("status").notNull(),
  toleranceVersion: text("tolerance_version").notNull(),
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
