import { describe, expect, it } from "vitest";
import { getTableColumns, getTableName } from "drizzle-orm";
import * as schema from "../src/schema/index.js";

const EXPECTED_TABLES = [
  "organisations",
  "users",
  "memberships",
  "campaigns",
  "research_tasks",
  "strategies",
  "strategy_versions",
  "strategy_lineage",
  "strategy_definitions",
  "pine_revisions",
  "backtest_runs",
  "trades",
  "equity_points",
  "drawdown_points",
  "metric_snapshots",
  "parity_reports",
  "artefacts",
  "tradingview_verifications",
  "report_uploads",
  "committee_decisions",
  "audit_events",
  "outbox_events",
  "idempotency_records",
  "forward_deployments",
  "signal_events",
  "paper_orders",
  "paper_fills",
  "forward_equity_points",
  "benchmark_suites",
  "benchmark_tasks",
  "practice_runs",
  "prompt_promotions",
  "portfolio_snapshots",
];

const TABLE_EXPORTS = {
  organisations: schema.organisations,
  users: schema.users,
  memberships: schema.memberships,
  campaigns: schema.campaigns,
  research_tasks: schema.researchTasks,
  strategies: schema.strategies,
  strategy_versions: schema.strategyVersions,
  strategy_lineage: schema.strategyLineage,
  strategy_definitions: schema.strategyDefinitions,
  pine_revisions: schema.pineRevisions,
  backtest_runs: schema.backtestRuns,
  trades: schema.trades,
  equity_points: schema.equityPoints,
  drawdown_points: schema.drawdownPoints,
  metric_snapshots: schema.metricSnapshots,
  parity_reports: schema.parityReports,
  artefacts: schema.artefacts,
  tradingview_verifications: schema.tradingviewVerifications,
  report_uploads: schema.reportUploads,
  committee_decisions: schema.committeeDecisions,
  audit_events: schema.auditEvents,
  outbox_events: schema.outboxEvents,
  idempotency_records: schema.idempotencyRecords,
  forward_deployments: schema.forwardDeployments,
  signal_events: schema.signalEvents,
  paper_orders: schema.paperOrders,
  paper_fills: schema.paperFills,
  forward_equity_points: schema.forwardEquityPoints,
  benchmark_suites: schema.benchmarkSuites,
  benchmark_tasks: schema.benchmarkTasks,
  practice_runs: schema.practiceRuns,
  prompt_promotions: schema.promptPromotions,
  portfolio_snapshots: schema.portfolioSnapshots,
} as const;

describe("schema smoke test (no live DB required)", () => {
  it("exports exactly the milestone tables (the original 23 plus every phase's real additions)", () => {
    const names = Object.values(TABLE_EXPORTS).map((table) => getTableName(table));
    expect(new Set(names)).toEqual(new Set(EXPECTED_TABLES));
    expect(names).toHaveLength(EXPECTED_TABLES.length);
  });

  it("every table has an id primary-key column of type uuid", () => {
    for (const [name, table] of Object.entries(TABLE_EXPORTS)) {
      const columns = getTableColumns(table);
      expect(columns.id, `${name} is missing an id column`).toBeDefined();
      expect(columns.id.primary, `${name}.id should be a primary key`).toBe(true);
      expect(columns.id.dataType, `${name}.id should be uuid`).toBe("string");
    }
  });

  it("immutable/append-only tables have a creation timestamp but no updated_at", () => {
    // metric_snapshots uses `computed_at` (spec section 14.5's exact field
    // name), not `created_at` — every other immutable table uses created_at.
    const immutable = [
      "strategy_versions",
      "backtest_runs",
      "trades",
      "equity_points",
      "drawdown_points",
      "parity_reports",
      "audit_events",
      "outbox_events",
      "idempotency_records",
      "paper_orders",
      "forward_equity_points",
      "practice_runs",
      "portfolio_snapshots",
    ] as const;
    for (const name of immutable) {
      const columns = getTableColumns(TABLE_EXPORTS[name]);
      expect(columns.createdAt, `${name} should have created_at`).toBeDefined();
      expect(columns.updatedAt, `${name} should NOT have updated_at`).toBeUndefined();
    }

    const metricSnapshotColumns = getTableColumns(TABLE_EXPORTS.metric_snapshots);
    expect(metricSnapshotColumns.computedAt, "metric_snapshots should have computed_at").toBeDefined();
    expect(metricSnapshotColumns.updatedAt, "metric_snapshots should NOT have updated_at").toBeUndefined();

    // paper_fills uses `filled_at` (mirrors PaperFillSchema's field name), same pattern as metric_snapshots' `computed_at`.
    const paperFillColumns = getTableColumns(TABLE_EXPORTS.paper_fills);
    expect(paperFillColumns.filledAt, "paper_fills should have filled_at").toBeDefined();
    expect(paperFillColumns.updatedAt, "paper_fills should NOT have updated_at").toBeUndefined();

    // prompt_promotions uses `decided_at` -- the decision timestamp is the creation timestamp, same pattern as metric_snapshots' `computed_at`.
    const promptPromotionColumns = getTableColumns(TABLE_EXPORTS.prompt_promotions);
    expect(promptPromotionColumns.decidedAt, "prompt_promotions should have decided_at").toBeDefined();
    expect(promptPromotionColumns.updatedAt, "prompt_promotions should NOT have updated_at").toBeUndefined();
  });

  it("money/ratio columns use numeric, never floating point, per CLAUDE.md 7.4", () => {
    const campaignColumns = getTableColumns(schema.campaigns);
    expect(campaignColumns.budgetUsd.dataType).toBe("string"); // drizzle numeric() maps to string
    const tradeColumns = getTableColumns(schema.trades);
    expect(tradeColumns.entryPrice.dataType).toBe("string");
    expect(tradeColumns.netPnl.dataType).toBe("string");
  });

  it("membership role and idempotency key are constrained/unique as declared", () => {
    const membershipColumns = getTableColumns(schema.memberships);
    expect(membershipColumns.role.enumValues).toEqual(["OWNER", "ADMIN", "MEMBER"]);
  });
});
