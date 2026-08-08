import { bigint, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { strategyVersions } from "./strategy.js";
import { backtestRuns } from "./testing.js";
import { users } from "./identity.js";
import { artefactKindEnum, uploadParseStatusEnum } from "./enums.js";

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
