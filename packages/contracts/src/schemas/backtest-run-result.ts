import { z } from "zod";
import { BacktestRunIdSchema, StrategyVersionIdSchema } from "../ids.js";
import { JobStatusSchema } from "../enums.js";

export const BACKTEST_RUN_RESULT_SCHEMA_VERSION = "1.0.0";

/**
 * Spec section 14.5 "BacktestRun" columns, given concretely: id,
 * strategy_version_id, runner_type, runner_version, dataset_version_id,
 * symbol_id, timeframe, segment_id, parameter_set_id, cost_model,
 * execution_model, status, started_at, completed_at, source_hash,
 * environment_hash, random_seed, error_code, artefact_prefix. The nested
 * `metrics` object uses CLAUDE_CODE_BUILD_PROMPT.md's "Independent metrics"
 * list — this also lines up with the KPI fields the trader-dev MCP
 * quick_backtest tool actually returns (netProfitPct, profitFactor,
 * winRatePct, maxDrawdownPct, ...), so it's a realistic target shape.
 */
export const BacktestRunResultSchema = z.object({
  schemaVersion: z.literal(BACKTEST_RUN_RESULT_SCHEMA_VERSION),
  backtestRunId: BacktestRunIdSchema,
  strategyVersionId: StrategyVersionIdSchema,
  runnerType: z.string().min(1),
  runnerVersion: z.string().min(1),
  datasetVersionId: z.string().min(1),
  symbolId: z.string().min(1),
  timeframe: z.string().min(1),
  segmentId: z.string().min(1).nullable(),
  parameterSetId: z.string().min(1),
  costModel: z.object({
    commissionType: z.enum(["percent", "cash_per_order", "cash_per_contract"]),
    commissionValue: z.number().nonnegative(),
    slippageTicks: z.number().nonnegative(),
  }),
  executionModel: z.object({
    positionSizingType: z.enum(["fixed", "cash", "percent_of_equity"]),
    positionSizingValue: z.number().positive(),
    marginLong: z.number().positive(),
    marginShort: z.number().positive(),
    pyramiding: z.literal(1),
  }),
  status: JobStatusSchema,
  startedAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
  sourceHash: z.string().min(1),
  environmentHash: z.string().min(1),
  randomSeed: z.number().int().nullable(),
  errorCode: z.string().min(1).nullable(),
  artefactPrefix: z.string().min(1),
  metrics: z.object({
    closedTradeCount: z.number().int().nonnegative(),
    grossProfit: z.number(),
    grossLoss: z.number(),
    netProfit: z.number(),
    profitFactor: z.number().nonnegative(),
    winRatePct: z.number().min(0).max(100),
    avgWin: z.number(),
    avgLoss: z.number(),
    payoffRatio: z.number().nonnegative(),
    maxDrawdown: z.number().nonnegative(),
    maxDrawdownPct: z.number().min(0).max(100),
    longestLosingStreak: z.number().int().nonnegative(),
    avgHoldingDurationBars: z.number().nonnegative(),
    monthlyReturnSeries: z.array(
      z.object({
        month: z.string().regex(/^\d{4}-\d{2}$/),
        returnPct: z.number(),
      }),
    ),
  }),
});

export type BacktestRunResult = z.infer<typeof BacktestRunResultSchema>;

export const exampleBacktestRunResult = {
  schemaVersion: BACKTEST_RUN_RESULT_SCHEMA_VERSION,
  backtestRunId: "018f4b3a-6e3a-7c4e-9b1a-000000000090",
  strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000030",
  runnerType: "tv_engine",
  runnerVersion: "tv_jul26_mc7",
  datasetVersionId: "bybit-btcusdt-1h-v3",
  symbolId: "BYBIT:BTCUSDT.P",
  timeframe: "60",
  segmentId: null,
  parameterSetId: "018f4b3a-6e3a-7c4e-9b1a-000000000091",
  costModel: { commissionType: "percent", commissionValue: 0.05, slippageTicks: 0 },
  executionModel: {
    positionSizingType: "percent_of_equity",
    positionSizingValue: 100,
    marginLong: 100,
    marginShort: 100,
    pyramiding: 1,
  },
  status: "SUCCEEDED",
  startedAt: "2026-08-07T12:00:00Z",
  completedAt: "2026-08-07T12:00:03Z",
  sourceHash: "sha256:6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a",
  environmentHash: "sha256:7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b",
  randomSeed: null,
  errorCode: null,
  artefactPrefix: "backtests/018f4b3a-6e3a-7c4e-9b1a-000000000090/",
  metrics: {
    closedTradeCount: 136,
    grossProfit: 2813.06,
    grossLoss: -8880.09,
    netProfit: -6067.03,
    profitFactor: 0.32,
    winRatePct: 17.65,
    avgWin: 117.21,
    avgLoss: -79.29,
    payoffRatio: 1.48,
    maxDrawdown: 6350.28,
    maxDrawdownPct: 61.75,
    longestLosingStreak: 9,
    avgHoldingDurationBars: 27.77,
    monthlyReturnSeries: [
      { month: "2025-01", returnPct: -4.2 },
      { month: "2025-02", returnPct: -8.9 },
    ],
  },
} satisfies z.input<typeof BacktestRunResultSchema>;
