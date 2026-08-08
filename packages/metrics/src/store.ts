import { eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { backtestRuns, drawdownPoints, equityPoints, metricSnapshots, trades } from "@arf-os/db";
import { createId, type MetricName } from "@arf-os/contracts";
import { computeDrawdown } from "./drawdown.js";
import { reconstructEquity } from "./equity.js";
import { computeAllMetrics } from "./trade-metrics.js";
import { CALCULATION_VERSION, type ClosedTrade } from "./types.js";

export interface IngestBacktestRunInput {
  strategyVersionId: string;
  runnerType: string;
  runnerVersion: string;
  datasetVersionId: string;
  symbolId: string;
  timeframe: string;
  segmentId?: string;
  parameterSetId: string;
  costModel: unknown;
  executionModel: unknown;
  sourceHash: string;
  environmentHash: string;
  artefactPrefix: string;
  initialCapital: number;
  trades: ClosedTrade[];
  /** Defaults to "SUCCEEDED" (this function's original contract: ingesting an already-finished run). A non-SUCCEEDED status skips equity/drawdown/metric computation entirely -- a failed or cancelled run has no real equity curve to reconstruct. */
  status?: "SUCCEEDED" | "FAILED_TERMINAL" | "CANCELLED";
  errorCode?: string;
  /** The user who triggered this run, if any (a background worker run has none). Feeds @arf-os/validation's role-separation check (CLAUDE.md section 3.4). */
  triggeredByUserId?: string;
}

export interface IngestBacktestRunResult {
  backtestRunId: string;
  metricSnapshotIds: string[];
}

/**
 * CLAUDE.md section 27 item 10 ("Independent trades/equity/metrics").
 * Bridges an already-normalised ClosedTrade[] ledger (produced by
 * whatever ingestion step owns turning raw source data -- a
 * @arf-os/tradingview parse result, a local runner's output -- into
 * trustworthy Date/number fields) into backtest_runs, trades,
 * equity_points, drawdown_points, and metric_snapshots rows, computing
 * equity/drawdown/metrics via this package's pure functions along the
 * way. All five tables already exist (Phase 2, packages/db/src/schema/
 * testing.ts); this is the first code that writes to any of them.
 *
 * `status` defaults to SUCCEEDED: this ingests an already-finished trade
 * ledger, not a running job (a job-lifecycle backtest_runs row belongs
 * to whichever worker actually drives execution -- a later phase). A
 * caller that already knows its run failed (e.g. a BacktestRunner
 * result) can pass status explicitly; equity/drawdown/metrics are only
 * computed for a SUCCEEDED run.
 */
export async function ingestBacktestRun(db: Database, input: IngestBacktestRunInput): Promise<IngestBacktestRunResult> {
  const status = input.status ?? "SUCCEEDED";
  const succeeded = status === "SUCCEEDED";
  const equity = succeeded ? reconstructEquity(input.trades, input.initialCapital) : [];
  const drawdown = succeeded ? computeDrawdown(equity) : [];
  const metrics = succeeded ? computeAllMetrics(input.trades, drawdown, equity) : null;

  return db.transaction(async (tx) => {
    const backtestRunId = createId<"BacktestRunId">();
    await tx.insert(backtestRuns).values({
      id: backtestRunId,
      strategyVersionId: input.strategyVersionId,
      runnerType: input.runnerType,
      runnerVersion: input.runnerVersion,
      datasetVersionId: input.datasetVersionId,
      symbolId: input.symbolId,
      timeframe: input.timeframe,
      segmentId: input.segmentId ?? null,
      parameterSetId: input.parameterSetId,
      costModel: input.costModel,
      executionModel: input.executionModel,
      status,
      completedAt: new Date(),
      sourceHash: input.sourceHash,
      environmentHash: input.environmentHash,
      errorCode: input.errorCode ?? null,
      artefactPrefix: input.artefactPrefix,
      triggeredByUserId: input.triggeredByUserId ?? null,
    });

    if (succeeded && input.trades.length > 0) {
      await tx.insert(trades).values(
        input.trades.map((trade) => ({
          id: createId<"TradeId">(),
          backtestRunId,
          direction: trade.direction,
          entryTime: trade.entryTime,
          exitTime: trade.exitTime,
          entryPrice: trade.entryPrice.toFixed(8),
          exitPrice: trade.exitPrice.toFixed(8),
          quantity: trade.quantity.toFixed(8),
          grossPnl: trade.grossPnl.toFixed(8),
          fees: trade.fees.toFixed(8),
          netPnl: trade.netPnl.toFixed(8),
          runner: input.runnerType,
        })),
      );
    }

    if (equity.length > 0) {
      await tx.insert(equityPoints).values(
        equity.map((point) => ({
          id: createId<"EquityPointId">(),
          backtestRunId,
          barTime: point.time,
          equityValue: point.equity.toFixed(8),
        })),
      );
    }

    if (drawdown.length > 0) {
      await tx.insert(drawdownPoints).values(
        drawdown.map((point) => ({
          id: createId<"DrawdownPointId">(),
          backtestRunId,
          barTime: point.time,
          drawdownValue: point.drawdown.toFixed(8),
          drawdownPct: point.drawdownPct.toFixed(4),
        })),
      );
    }

    const metricSnapshotIds: string[] = [];
    const metricRows = Object.entries(metrics ?? {})
      .filter(([, result]) => result.value !== null)
      .map(([metricName, result]) => {
        const id = createId<"MetricSnapshotId">();
        metricSnapshotIds.push(id);
        return {
          id,
          metricName: metricName as MetricName,
          value: result.value!.toFixed(8),
          unit: result.unit,
          calculationVersion: CALCULATION_VERSION,
          scopeType: "RUN" as const,
          scopeId: backtestRunId,
        };
      });
    if (metricRows.length > 0) {
      await tx.insert(metricSnapshots).values(metricRows);
    }

    return { backtestRunId, metricSnapshotIds };
  });
}

export async function getMetricSnapshotsForRun(db: Database, backtestRunId: string) {
  return db.select().from(metricSnapshots).where(eq(metricSnapshots.scopeId, backtestRunId));
}
