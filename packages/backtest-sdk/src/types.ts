import type { ClosedTrade } from "@arf-os/metrics";

/**
 * CLAUDE.md section 13's exact BacktestRunner interface and result
 * contract. `trades` alone is "enough data to reconstruct" equity (via
 * @arf-os/metrics' reconstructEquity), so BacktestResult doesn't
 * duplicate an equity array -- the same trades feed both the trade
 * ledger and the equity/drawdown/metric computation downstream
 * (store.ts).
 */
export interface RunnerCapabilities {
  runnerName: string;
  runnerVersion: string;
  supportsCompile: boolean;
  supportsCancel: boolean;
  maxConcurrentRuns: number;
  supportedAssetClasses: string[];
}

export interface CompileInput {
  source: string;
  manifest: unknown;
}

export interface CompileResult {
  status: "SUCCEEDED" | "FAILED";
  codeHash: string;
  diagnostics: string[];
}

export interface OhlcBar {
  time: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CostModel {
  commissionType: "percent" | "cash_per_order" | "cash_per_contract";
  commissionValue: number;
  slippageTicks: number;
}

export interface ExecutionModel {
  fillModel: string;
}

export interface BacktestInput {
  strategyVersionId: string;
  source: string;
  manifest: unknown;
  parameters: Record<string, number | string | boolean>;
  symbol: string;
  timeframe: string;
  datasetVersionId: string;
  bars: OhlcBar[];
  initialCapital: number;
  costModel: CostModel;
  executionModel: ExecutionModel;
  randomSeed?: number;
}

export interface BacktestTiming {
  startedAt: Date;
  completedAt: Date;
  durationMs: number;
}

export interface BacktestErrorDetails {
  code: string;
  message: string;
}

export interface BacktestResult {
  runnerName: string;
  runnerVersion: string;
  codeHash: string;
  manifestHash: string;
  datasetHash: string;
  environmentHash: string;
  parameters: Record<string, number | string | boolean>;
  costModel: CostModel;
  executionModel: ExecutionModel;
  trades: ClosedTrade[];
  /** CLAUDE.md section 13: "Do not normalise away runner-specific warnings. Preserve them." Free-text, runner-defined -- never filtered or deduplicated by this package. */
  warnings: string[];
  timing: BacktestTiming;
  status: "SUCCEEDED" | "FAILED" | "CANCELLED";
  errorDetails: BacktestErrorDetails | null;
}

export class RunnerCancelNotSupportedError extends Error {
  constructor(runnerName: string) {
    super(`${runnerName} runs synchronously and has nothing in flight to cancel.`);
    this.name = "RunnerCancelNotSupportedError";
  }
}

export interface BacktestRunner {
  capabilities(): RunnerCapabilities;
  compile(input: CompileInput): Promise<CompileResult>;
  run(input: BacktestInput): Promise<BacktestResult>;
  cancel(runId: string): Promise<void>;
}
