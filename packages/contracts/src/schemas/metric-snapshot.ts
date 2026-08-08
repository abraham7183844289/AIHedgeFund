import { z } from "zod";
import { MetricSnapshotIdSchema } from "../ids.js";

export const METRIC_SNAPSHOT_SCHEMA_VERSION = "1.0.0";

/**
 * Spec section 14.5 "MetricSnapshot" columns, given concretely:
 * metric_name, value, unit, calculation_version, scope_type, scope_id,
 * computed_at ("avoid one wide table; maintain versioned/materialised read
 * models"). `metricName` is seeded from CLAUDE_CODE_BUILD_PROMPT.md's
 * "Independent metrics" list (the milestone-scoped subset of the spec's
 * full section 12.5 catalogue). `scopeType` extends CLAUDE.md section 14's
 * scope list (run, segment, strategy version, symbol, parameter set,
 * forward deployment, portfolio) with MONTH, needed to represent the
 * monthly return series as one row per month rather than a wide array.
 */
export const MetricNameSchema = z.enum([
  "CLOSED_TRADE_COUNT",
  "GROSS_PROFIT",
  "GROSS_LOSS",
  "NET_PROFIT",
  "PROFIT_FACTOR",
  "WIN_RATE",
  "AVG_WIN",
  "AVG_LOSS",
  "PAYOFF_RATIO",
  "MAX_DRAWDOWN",
  "MAX_DRAWDOWN_PCT",
  "LONGEST_LOSING_STREAK",
  "AVG_HOLDING_DURATION",
  "MONTHLY_RETURN",
]);
export type MetricName = z.infer<typeof MetricNameSchema>;

export const MetricScopeTypeSchema = z.enum([
  "RUN",
  "SEGMENT",
  "STRATEGY_VERSION",
  "SYMBOL",
  "PARAMETER_SET",
  "FORWARD_DEPLOYMENT",
  "PORTFOLIO",
  "MONTH",
]);
export type MetricScopeType = z.infer<typeof MetricScopeTypeSchema>;

export const MetricSnapshotSchema = z.object({
  schemaVersion: z.literal(METRIC_SNAPSHOT_SCHEMA_VERSION),
  metricSnapshotId: MetricSnapshotIdSchema,
  metricName: MetricNameSchema,
  value: z.number(),
  unit: z.string().min(1),
  calculationVersion: z.string().min(1),
  scopeType: MetricScopeTypeSchema,
  scopeId: z.string().min(1),
  computedAt: z.string().datetime(),
});

export type MetricSnapshot = z.infer<typeof MetricSnapshotSchema>;

export const exampleMetricSnapshot = {
  schemaVersion: METRIC_SNAPSHOT_SCHEMA_VERSION,
  metricSnapshotId: "018f4b3a-6e3a-7c4e-9b1a-000000000080",
  metricName: "PROFIT_FACTOR",
  value: 0.31678324,
  unit: "ratio",
  calculationVersion: "1.0.0",
  scopeType: "RUN",
  scopeId: "018f4b3a-6e3a-7c4e-9b1a-000000000081",
  computedAt: "2026-08-07T12:00:00Z",
} satisfies z.input<typeof MetricSnapshotSchema>;
