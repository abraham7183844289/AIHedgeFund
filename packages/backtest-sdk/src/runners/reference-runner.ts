import type { ClosedTrade } from "@arf-os/metrics";
import { sha256 } from "../hash.js";
import type {
  BacktestInput,
  BacktestResult,
  BacktestRunner,
  CompileInput,
  CompileResult,
  CostModel,
  RunnerCapabilities,
} from "../types.js";
import { RunnerCancelNotSupportedError } from "../types.js";

const RUNNER_NAME = "reference-runner";
const RUNNER_VERSION = "1.0.0";
const ENVIRONMENT_HASH = sha256(`${RUNNER_NAME}@${RUNNER_VERSION}:node${process.version}`);

/**
 * CLAUDE.md section 13's local BacktestRunner, scoped honestly: this is
 * NOT a Pine interpreter (building one is its own large undertaking, out
 * of scope here) and makes no TradingView-parity claim (that's section
 * 27 item 14, a separate phase). It evaluates one fixed, narrow signal
 * -- a long-only fast/slow SMA crossover -- against whatever bars it's
 * given, with real cost/slippage application, producing genuinely
 * computed trades rather than fabricated ones. `input.source` and
 * `input.manifest` are hashed for identity/traceability but their
 * actual Pine content is not executed; the crossover parameters come
 * from `input.parameters.fastLength`/`slowLength` only.
 */
export class ReferenceRunner implements BacktestRunner {
  capabilities(): RunnerCapabilities {
    return {
      runnerName: RUNNER_NAME,
      runnerVersion: RUNNER_VERSION,
      supportsCompile: false,
      supportsCancel: false,
      maxConcurrentRuns: 1,
      supportedAssetClasses: ["crypto", "crypto_perp"],
    };
  }

  async compile(input: CompileInput): Promise<CompileResult> {
    return {
      status: "SUCCEEDED",
      codeHash: sha256(input.source),
      diagnostics: ["ReferenceRunner does not parse or execute Pine source; this only records its identity hash."],
    };
  }

  async cancel(): Promise<void> {
    throw new RunnerCancelNotSupportedError(RUNNER_NAME);
  }

  async run(input: BacktestInput): Promise<BacktestResult> {
    const startedAt = new Date();
    const warnings: string[] = [];

    const fastLength = boundedInt(input.parameters.fastLength, 10, 2, 100);
    const slowLength = boundedInt(input.parameters.slowLength, 30, 3, 200);
    if (slowLength <= fastLength) {
      warnings.push(`slowLength (${slowLength}) is not greater than fastLength (${fastLength}); crossover signals may be unstable.`);
    }

    const codeHash = sha256(input.source);
    const manifestHash = sha256(JSON.stringify(input.manifest));
    const datasetHash = sha256(
      `${input.datasetVersionId}:${input.bars.length}:${input.bars[0]?.time.toISOString() ?? ""}:${input.bars[input.bars.length - 1]?.time.toISOString() ?? ""}`,
    );

    if (input.bars.length < slowLength + 2) {
      return {
        runnerName: RUNNER_NAME,
        runnerVersion: RUNNER_VERSION,
        codeHash,
        manifestHash,
        datasetHash,
        environmentHash: ENVIRONMENT_HASH,
        parameters: input.parameters,
        costModel: input.costModel,
        executionModel: input.executionModel,
        trades: [],
        warnings,
        timing: { startedAt, completedAt: new Date(), durationMs: 0 },
        status: "FAILED",
        errorDetails: { code: "INSUFFICIENT_BARS", message: `Need at least ${slowLength + 2} bars, got ${input.bars.length}.` },
      };
    }

    const closes = input.bars.map((bar) => bar.close);
    const trades = runSmaCrossover(input, closes, fastLength, slowLength);

    if (trades.length < 5) {
      warnings.push(`Only ${trades.length} closed trade(s) on this dataset; statistical confidence is weak.`);
    }

    const completedAt = new Date();
    return {
      runnerName: RUNNER_NAME,
      runnerVersion: RUNNER_VERSION,
      codeHash,
      manifestHash,
      datasetHash,
      environmentHash: ENVIRONMENT_HASH,
      parameters: input.parameters,
      costModel: input.costModel,
      executionModel: input.executionModel,
      trades,
      warnings,
      timing: { startedAt, completedAt, durationMs: completedAt.getTime() - startedAt.getTime() },
      status: "SUCCEEDED",
      errorDetails: null,
    };
  }
}

function boundedInt(raw: unknown, fallback: number, min: number, max: number): number {
  const value = typeof raw === "number" ? Math.round(raw) : fallback;
  return Math.min(Math.max(value, min), max);
}

function sma(closes: number[], length: number, index: number): number | null {
  if (index < length - 1) return null;
  let sum = 0;
  for (let i = index - length + 1; i <= index; i++) sum += closes[i]!;
  return sum / length;
}

/** Slippage is applied as basis points of price (input.costModel.slippageTicks / 10,000) -- a documented simplification, since a real tick-size isn't defined for this fixture dataset. */
function applySlippage(price: number, costModel: CostModel, side: "buy" | "sell"): number {
  const bps = costModel.slippageTicks / 10_000;
  return side === "buy" ? price * (1 + bps) : price * (1 - bps);
}

function commissionFor(price: number, quantity: number, costModel: CostModel): number {
  switch (costModel.commissionType) {
    case "percent":
      return price * quantity * (costModel.commissionValue / 100);
    case "cash_per_order":
      return costModel.commissionValue;
    case "cash_per_contract":
      return costModel.commissionValue * quantity;
  }
}

/** Long-only fast/slow SMA crossover, entering/exiting at the next bar's open after a signal bar closes (confirmed-bar logic, matching the next-bar-entry convention @arf-os/pine's generated templates already use). Quantity is fixed at 1 unit -- position sizing is out of scope for this reference implementation. */
function runSmaCrossover(input: BacktestInput, closes: number[], fastLength: number, slowLength: number): ClosedTrade[] {
  const trades: ClosedTrade[] = [];
  const quantity = 1;
  let entryIndex: number | null = null;
  let entryPrice: number | null = null;

  for (let i = slowLength; i < input.bars.length - 1; i++) {
    const fastPrev = sma(closes, fastLength, i - 1);
    const slowPrev = sma(closes, slowLength, i - 1);
    const fastCur = sma(closes, fastLength, i);
    const slowCur = sma(closes, slowLength, i);
    if (fastPrev === null || slowPrev === null || fastCur === null || slowCur === null) continue;

    const crossUp = fastPrev <= slowPrev && fastCur > slowCur;
    const crossDown = fastPrev >= slowPrev && fastCur < slowCur;

    if (entryIndex === null && crossUp) {
      const entryBar = input.bars[i + 1]!;
      entryIndex = i + 1;
      entryPrice = applySlippage(entryBar.open, input.costModel, "buy");
    } else if (entryIndex !== null && entryPrice !== null && crossDown) {
      const exitBar = input.bars[i + 1]!;
      const exitPrice = applySlippage(exitBar.open, input.costModel, "sell");
      const grossPnl = (exitPrice - entryPrice) * quantity;
      const fees = commissionFor(entryPrice, quantity, input.costModel) + commissionFor(exitPrice, quantity, input.costModel);

      trades.push({
        direction: "LONG",
        entryTime: input.bars[entryIndex]!.time,
        exitTime: exitBar.time,
        entryPrice,
        exitPrice,
        quantity,
        grossPnl,
        fees,
        netPnl: grossPnl - fees,
      });

      entryIndex = null;
      entryPrice = null;
    }
  }

  return trades;
}
