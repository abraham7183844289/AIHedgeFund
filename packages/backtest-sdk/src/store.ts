import type { Database } from "@arf-os/db";
import { ingestBacktestRun, type IngestBacktestRunResult } from "@arf-os/metrics";
import type { BacktestResult } from "./types.js";

export interface PersistBacktestResultContext {
  strategyVersionId: string;
  symbolId: string;
  timeframe: string;
  datasetVersionId: string;
  parameterSetId: string;
  segmentId?: string;
  artefactPrefix: string;
  initialCapital: number;
  triggeredByUserId?: string;
}

/**
 * Bridges a BacktestRunner's result (packages/backtest-sdk's concern:
 * running a strategy) into @arf-os/metrics' ingestBacktestRun (that
 * package's concern: independently computing equity/drawdown/metrics
 * from a trade ledger) -- this file adds no calculation logic of its
 * own. `result.status`/`errorDetails` map onto ingestBacktestRun's
 * status/errorCode so a FAILED run is recorded honestly, not coerced
 * into a fabricated SUCCEEDED equity curve.
 */
export async function persistBacktestResult(
  db: Database,
  result: BacktestResult,
  context: PersistBacktestResultContext,
): Promise<IngestBacktestRunResult> {
  return ingestBacktestRun(db, {
    strategyVersionId: context.strategyVersionId,
    runnerType: result.runnerName,
    runnerVersion: result.runnerVersion,
    datasetVersionId: context.datasetVersionId,
    symbolId: context.symbolId,
    timeframe: context.timeframe,
    ...(context.segmentId !== undefined ? { segmentId: context.segmentId } : {}),
    parameterSetId: context.parameterSetId,
    costModel: result.costModel,
    executionModel: result.executionModel,
    sourceHash: result.codeHash,
    environmentHash: result.environmentHash,
    artefactPrefix: context.artefactPrefix,
    initialCapital: context.initialCapital,
    ...(context.triggeredByUserId !== undefined ? { triggeredByUserId: context.triggeredByUserId } : {}),
    trades: result.trades,
    status: result.status === "SUCCEEDED" ? "SUCCEEDED" : result.status === "CANCELLED" ? "CANCELLED" : "FAILED_TERMINAL",
    ...(result.errorDetails ? { errorCode: result.errorDetails.code } : {}),
  });
}
