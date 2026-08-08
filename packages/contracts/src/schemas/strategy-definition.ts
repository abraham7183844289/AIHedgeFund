import { z } from "zod";

export const STRATEGY_DEFINITION_SCHEMA_VERSION = "1.0.0";

/**
 * Strategy Definition Language (SDL). Spec section 9.1 gives a full JSON
 * example this mirrors directly. Per section 9.2: no free-form executable
 * logic, every field schema-validated, expressions use an approved
 * expression grammar (grammar enforcement itself belongs to packages/pine,
 * not this contract — here expressions are validated as non-empty strings).
 */

const ParameterRefSchema = z.object({
  parameter: z.string().min(1),
});

const SignalDefinitionSchema = z
  .object({
    type: z.string().min(1),
  })
  .catchall(z.union([z.string(), z.number(), z.boolean(), ParameterRefSchema]));

export const ParameterDeclarationSchema = z.object({
  key: z.string().min(1),
  type: z.enum(["int", "float", "bool", "string"]),
  default: z.union([z.number(), z.string(), z.boolean()]),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
});

export type ParameterDeclaration = z.infer<typeof ParameterDeclarationSchema>;

const RiskExitSchema = z.object({
  type: z.string().min(1),
  valueParameter: z.string().min(1),
});

export const StrategyDefinitionSchema = z.object({
  schemaVersion: z.literal(STRATEGY_DEFINITION_SCHEMA_VERSION),
  strategy: z.object({
    name: z.string().min(1),
    family: z.string().min(1),
    thesis: z.string().min(1),
    directions: z.array(z.enum(["long", "short"])).min(1),
  }),
  market: z.object({
    assetClass: z.string().min(1),
    symbols: z.array(z.string().min(1)).min(1),
    timeframe: z.string().min(1),
    timezone: z.string().min(1),
    session: z.string().min(1),
    chartType: z.string().min(1),
  }),
  signals: z.record(z.string(), z.union([SignalDefinitionSchema, z.string()])),
  execution: z.object({
    entryOrder: z.enum(["market", "stop", "limit"]),
    pyramiding: z.number().int().min(0),
    allowReversal: z.boolean(),
    processOnClose: z.boolean(),
    calcOnEveryTick: z.boolean(),
  }),
  risk: z.object({
    sizingModel: z.string().min(1),
    sizePercent: z.number().positive(),
    leverage: z.number().positive(),
    stopLoss: RiskExitSchema,
    takeProfit: RiskExitSchema,
    oneStopOneTarget: z.literal(true),
  }),
  costs: z.object({
    commissionType: z.enum(["percent", "cash_per_order", "cash_per_contract"]),
    commissionValue: z.number().nonnegative(),
    slippageTicks: z.number().nonnegative(),
  }),
  parameters: z.array(ParameterDeclarationSchema),
  segments: z.object({
    warmupBars: z.number().int().nonnegative(),
    selectionMode: z.string().min(1),
    embargoBars: z.number().int().nonnegative(),
  }),
  falsification: z.array(z.string().min(1)),
});

export type StrategyDefinition = z.infer<typeof StrategyDefinitionSchema>;

export const exampleStrategyDefinition = {
  schemaVersion: STRATEGY_DEFINITION_SCHEMA_VERSION,
  strategy: {
    name: "EMA Trend Continuation",
    family: "trend_following",
    thesis: "Price trades in the direction of a fast/slow EMA relationship.",
    directions: ["long", "short"],
  },
  market: {
    assetClass: "crypto_perp",
    symbols: ["BYBIT:BTCUSDT.P"],
    timeframe: "60",
    timezone: "UTC",
    session: "0000-2359:1234567",
    chartType: "standard",
  },
  signals: {
    trend: {
      type: "ema_relation",
      fastLength: { parameter: "fast_length" },
      slowLength: { parameter: "slow_length" },
    },
    longEntry: "trend.bullish",
    shortEntry: "trend.bearish",
  },
  execution: {
    entryOrder: "market",
    pyramiding: 0,
    allowReversal: false,
    processOnClose: true,
    calcOnEveryTick: false,
  },
  risk: {
    sizingModel: "percent_of_equity",
    sizePercent: 100,
    leverage: 1,
    stopLoss: { type: "atr_multiple", valueParameter: "stop_atr_mult" },
    takeProfit: { type: "atr_multiple", valueParameter: "target_atr_mult" },
    oneStopOneTarget: true,
  },
  costs: {
    commissionType: "percent",
    commissionValue: 0.05,
    slippageTicks: 0,
  },
  parameters: [
    { key: "fast_length", type: "int", default: 20, min: 10, max: 50, step: 5 },
    { key: "slow_length", type: "int", default: 50, min: 30, max: 100, step: 5 },
    { key: "stop_atr_mult", type: "float", default: 2, min: 1, max: 4, step: 0.5 },
    { key: "target_atr_mult", type: "float", default: 3, min: 1, max: 6, step: 0.5 },
  ],
  segments: {
    warmupBars: 200,
    selectionMode: "anchored_walk_forward",
    embargoBars: 50,
  },
  falsification: [
    "OOS profit factor falls below 1.0",
    "Max drawdown exceeds 40% in any segment",
  ],
} satisfies z.input<typeof StrategyDefinitionSchema>;
