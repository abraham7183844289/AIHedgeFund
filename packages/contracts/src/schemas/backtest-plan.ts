import { z } from "zod";
import { BacktestPlanIdSchema, StrategyVersionIdSchema } from "../ids.js";
import { JobStatusSchema } from "../enums.js";

export const BACKTEST_PLAN_SCHEMA_VERSION = "1.0.0";

/**
 * No dedicated schema exists in the spec for BacktestPlan. Designed from the
 * backtest stage sequence (section 12.1: Stage A Compile/smoke, B Baseline,
 * C In-sample search, D Validation segment, E Final holdout, F TradingView
 * parity, G Forward test) and the reproducibility field list every result
 * must pin down (section 3.5).
 */
export const BacktestStageSchema = z.enum([
  "COMPILE_SMOKE",
  "BASELINE",
  "IN_SAMPLE_SEARCH",
  "VALIDATION_SEGMENT",
  "FINAL_HOLDOUT",
  "TRADINGVIEW_PARITY",
  "FORWARD_TEST",
]);
export type BacktestStage = z.infer<typeof BacktestStageSchema>;

export const BacktestPlanSchema = z.object({
  schemaVersion: z.literal(BACKTEST_PLAN_SCHEMA_VERSION),
  backtestPlanId: BacktestPlanIdSchema,
  strategyVersionId: StrategyVersionIdSchema,
  stages: z
    .array(
      z.object({
        stage: BacktestStageSchema,
        status: JobStatusSchema,
      }),
    )
    .min(1),
  reproducibility: z.object({
    sourceHash: z.string().min(1),
    manifestHash: z.string().min(1),
    datasetId: z.string().min(1),
    datasetChecksum: z.string().min(1),
    symbol: z.string().min(1),
    venue: z.string().min(1),
    timeframe: z.string().min(1),
    sessionTimezone: z.string().min(1),
    dateRangeStart: z.string().datetime(),
    dateRangeEnd: z.string().datetime(),
    pineVersion: z.number().int().positive(),
    runnerVersion: z.string().min(1),
    commissionType: z.enum(["percent", "cash_per_order", "cash_per_contract"]),
    commissionValue: z.number().nonnegative(),
    slippageTicks: z.number().nonnegative(),
    positionSizingType: z.enum(["fixed", "cash", "percent_of_equity"]),
    positionSizingValue: z.number().positive(),
    leverage: z.number().positive(),
    parameterValues: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
    randomSeed: z.number().int().nullable(),
  }),
  createdAt: z.string().datetime(),
});

export type BacktestPlan = z.infer<typeof BacktestPlanSchema>;

export const exampleBacktestPlan = {
  schemaVersion: BACKTEST_PLAN_SCHEMA_VERSION,
  backtestPlanId: "018f4b3a-6e3a-7c4e-9b1a-000000000070",
  strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000030",
  stages: [
    { stage: "COMPILE_SMOKE", status: "SUCCEEDED" },
    { stage: "BASELINE", status: "QUEUED" },
  ],
  reproducibility: {
    sourceHash: "sha256:3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d",
    manifestHash: "sha256:4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
    datasetId: "bybit-btcusdt-1h-v3",
    datasetChecksum: "sha256:5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f",
    symbol: "BTCUSDT",
    venue: "BYBIT",
    timeframe: "60",
    sessionTimezone: "UTC",
    dateRangeStart: "2025-01-01T00:00:00Z",
    dateRangeEnd: "2025-08-01T00:00:00Z",
    pineVersion: 6,
    runnerVersion: "tv_jul26_mc7",
    commissionType: "percent",
    commissionValue: 0.05,
    slippageTicks: 0,
    positionSizingType: "percent_of_equity",
    positionSizingValue: 100,
    leverage: 1,
    parameterValues: { fast_length: 20, slow_length: 50 },
    randomSeed: null,
  },
  createdAt: "2026-08-07T12:00:00Z",
} satisfies z.input<typeof BacktestPlanSchema>;
