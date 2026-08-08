import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { backtestRuns, equityPoints, metricSnapshots, reportUploads, trades, tradingviewVerifications, parityReports } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import { parseTradingViewCsv } from "./parse.js";
import { computeParity, DEFAULT_PARITY_TOLERANCES, type LocalParityEvidence, type ParityTolerances } from "./parity.js";
import type { ParsedTrade, ParseResult } from "./types.js";

/**
 * CLAUDE.md section 15.1: "Preserve raw upload, store derived parse
 * outputs separately." report_uploads (packages/db, Phase 2) already
 * stores the raw upload's identity (checksum/objectKey/fileType) at
 * upload time -- a separate, earlier step this package doesn't own
 * (presigned uploads are an apps/api concern, a later phase). This
 * function only updates the row's parse outcome: PENDING -> PARSED or
 * REJECTED, plus the warnings collected along the way.
 *
 * It deliberately does not persist the parsed trades/metrics themselves
 * anywhere -- that's "derived parse output," which per section 15.1
 * belongs in object storage as its own artefact, and reconstructing a
 * relational trade ledger from it is CLAUDE.md section 27 item 10's job
 * ("Independent trades/equity/metrics"), not this phase's. The caller
 * receives the full ParseResult and is responsible for handing it to
 * whatever writes that artefact.
 */
export async function recordParseResult(db: Database, reportUploadId: string, result: ParseResult<unknown>): Promise<void> {
  await db
    .update(reportUploads)
    .set({
      parseStatus: result.status,
      parseWarnings: result.warnings.map((w) => `${w.code}: ${w.message}`),
      updatedAt: new Date(),
    })
    .where(eq(reportUploads.id, reportUploadId));
}

export interface CreateTradingViewVerificationInput {
  strategyVersionId: string;
  pineHash: string;
  symbol: string;
  timeframe: string;
  settingsSnapshot: unknown;
}

/** CLAUDE.md section 13.2 step 1: the operator declares the verification task before uploading anything. */
export async function createTradingViewVerification(db: Database, input: CreateTradingViewVerificationInput): Promise<{ id: string }> {
  const id = createId<"TradingViewVerificationId">();
  await db.insert(tradingviewVerifications).values({
    id,
    strategyVersionId: input.strategyVersionId,
    pineHash: input.pineHash,
    symbol: input.symbol,
    timeframe: input.timeframe,
    settingsSnapshot: input.settingsSnapshot,
    status: "PENDING",
  });
  return { id };
}

export interface UploadAndParseReportInput {
  tradingviewVerificationId: string;
  fileType: "PERFORMANCE_SUMMARY" | "LIST_OF_TRADES";
  csvText: string;
  uploadedByUserId?: string;
}

export interface UploadAndParseReportResult {
  reportUploadId: string;
  parseResult: ParseResult<ParsedTrade[] | { metrics: Record<string, number | string> }>;
}

/**
 * No presigned upload step exists yet (see recordParseResult's doc
 * comment) -- this MVP accepts the CSV's raw text directly in the API
 * request body (CLAUDE.md section 13.2's human-assisted, one-file-at-a-
 * time workflow, not a bulk pipeline), computes its checksum, inserts
 * the report_uploads row, and parses it inline via parseTradingViewCsv.
 */
export async function uploadAndParseReport(db: Database, input: UploadAndParseReportInput): Promise<UploadAndParseReportResult> {
  const checksum = `sha256:${createHash("sha256").update(input.csvText).digest("hex")}`;
  const reportUploadId = createId<"ReportUploadId">();

  await db.insert(reportUploads).values({
    id: reportUploadId,
    tradingviewVerificationId: input.tradingviewVerificationId,
    fileType: input.fileType,
    checksum,
    sizeBytes: Buffer.byteLength(input.csvText, "utf8"),
    objectKey: `inline/${reportUploadId}`,
    uploadedByUserId: input.uploadedByUserId ?? null,
    parseStatus: "PENDING",
  });

  const parseResult = parseTradingViewCsv(input.csvText);
  await recordParseResult(db, reportUploadId, parseResult);

  return { reportUploadId, parseResult };
}

export interface RunTradingViewParityCheckInput {
  strategyVersionId: string;
  tradingviewVerificationId: string;
  performanceSummaryCsv: string;
  listOfTradesCsv: string;
  uploadedByUserId?: string;
}

export interface RunTradingViewParityCheckResult {
  performanceSummaryUploadId: string;
  listOfTradesUploadId: string;
  parityReportId: string | null;
  rejectionReason: string | null;
}

/**
 * CLAUDE.md section 13.2 steps 6-10, end to end: upload+parse both
 * exports, load the strategy version's latest SUCCEEDED local backtest
 * run as the "local" side of the comparison, call
 * @arf-os/tradingview's computeParity, persist the result, and reflect
 * the outcome on the verification task's status. Kept as one
 * orchestrating function (not split across apps/api) so the API route
 * handler stays thin per CLAUDE.md section 17.1 ("call application
 * service").
 *
 * If the List of Trades upload doesn't parse (wrong report type,
 * missing columns, empty file), there is nothing to compare -- no
 * parity_reports row is written, and the verification is marked
 * FAILED with the parse rejection reason. The Performance Summary
 * upload is still recorded either way (CLAUDE.md section 15: never
 * hide a failed backtest, and the same discipline applies to a failed
 * upload).
 */
export async function runTradingViewParityCheck(
  db: Database,
  input: RunTradingViewParityCheckInput,
  tolerances: ParityTolerances = DEFAULT_PARITY_TOLERANCES,
): Promise<RunTradingViewParityCheckResult> {
  const [performanceSummaryUpload, listOfTradesUpload] = await Promise.all([
    uploadAndParseReport(db, {
      tradingviewVerificationId: input.tradingviewVerificationId,
      fileType: "PERFORMANCE_SUMMARY",
      csvText: input.performanceSummaryCsv,
      ...(input.uploadedByUserId !== undefined ? { uploadedByUserId: input.uploadedByUserId } : {}),
    }),
    uploadAndParseReport(db, {
      tradingviewVerificationId: input.tradingviewVerificationId,
      fileType: "LIST_OF_TRADES",
      csvText: input.listOfTradesCsv,
      ...(input.uploadedByUserId !== undefined ? { uploadedByUserId: input.uploadedByUserId } : {}),
    }),
  ]);

  if (listOfTradesUpload.parseResult.status !== "PARSED" || listOfTradesUpload.parseResult.reportType !== "LIST_OF_TRADES") {
    const rejectionReason =
      listOfTradesUpload.parseResult.status === "REJECTED"
        ? listOfTradesUpload.parseResult.reason
        : "The List of Trades upload did not parse as a List of Trades report.";
    await db.update(tradingviewVerifications).set({ status: "FAILED", updatedAt: new Date() }).where(eq(tradingviewVerifications.id, input.tradingviewVerificationId));
    return {
      performanceSummaryUploadId: performanceSummaryUpload.reportUploadId,
      listOfTradesUploadId: listOfTradesUpload.reportUploadId,
      parityReportId: null,
      rejectionReason,
    };
  }

  const reportedTrades = listOfTradesUpload.parseResult.data as ParsedTrade[];

  const [localRun] = await db
    .select()
    .from(backtestRuns)
    .where(and(eq(backtestRuns.strategyVersionId, input.strategyVersionId), eq(backtestRuns.status, "SUCCEEDED")))
    .orderBy(desc(backtestRuns.createdAt))
    .limit(1);

  const localEvidence = await loadLocalParityEvidence(db, localRun?.id ?? null);
  const parity = computeParity(localEvidence, { trades: reportedTrades }, tolerances);

  const parityReportId = createId<"ParityReportId">();
  await db.insert(parityReports).values({
    id: parityReportId,
    strategyVersionId: input.strategyVersionId,
    backtestRunId: localRun?.id ?? null,
    tradingviewVerificationId: input.tradingviewVerificationId,
    status: parity.status,
    toleranceVersion: parity.toleranceVersion,
    closedTradeCountLocal: parity.closedTradeCountLocal,
    closedTradeCountReported: parity.closedTradeCountReported,
    netProfitLocal: (parity.netProfitLocal ?? 0).toFixed(8),
    netProfitReported: parity.netProfitReported === null ? null : parity.netProfitReported.toFixed(8),
    commissionLocal: parity.commissionLocal === null ? null : parity.commissionLocal.toFixed(8),
    commissionReported: null,
    maxDrawdownLocal: parity.maxDrawdownLocal === null ? null : parity.maxDrawdownLocal.toFixed(8),
    maxDrawdownReported: null,
    totalReturnPctLocal: parity.totalReturnPctLocal === null ? null : parity.totalReturnPctLocal.toFixed(4),
    totalReturnPctReported: null,
    firstTradeMatches: parity.firstTradeMatches,
    lastTradeMatches: parity.lastTradeMatches,
    firstDivergence: parity.firstDivergence,
  });

  const verificationStatus = parity.status === "PASS" ? "VERIFIED" : parity.status === "FAIL" ? "PARITY_FAILED" : "INSUFFICIENT_DATA";
  await db
    .update(tradingviewVerifications)
    .set({ status: verificationStatus, updatedAt: new Date() })
    .where(eq(tradingviewVerifications.id, input.tradingviewVerificationId));

  return {
    performanceSummaryUploadId: performanceSummaryUpload.reportUploadId,
    listOfTradesUploadId: listOfTradesUpload.reportUploadId,
    parityReportId,
    rejectionReason: null,
  };
}

async function loadLocalParityEvidence(db: Database, backtestRunId: string | null): Promise<LocalParityEvidence> {
  if (!backtestRunId) {
    return { trades: [], netProfit: null, commission: null, maxDrawdownPct: null, totalReturnPct: null };
  }

  const [tradeRows, metricRows, equityRows] = await Promise.all([
    db.select().from(trades).where(eq(trades.backtestRunId, backtestRunId)).orderBy(trades.entryTime),
    db.select().from(metricSnapshots).where(eq(metricSnapshots.scopeId, backtestRunId)),
    db.select().from(equityPoints).where(eq(equityPoints.backtestRunId, backtestRunId)).orderBy(equityPoints.barTime),
  ]);

  const metric = (name: string): number | null => {
    const row = metricRows.find((m) => m.metricName === name);
    return row ? Number(row.value) : null;
  };

  const commission = tradeRows.length > 0 ? tradeRows.reduce((sum, t) => sum + Number(t.fees), 0) : null;
  const firstEquity = equityRows[0] ? Number(equityRows[0].equityValue) : null;
  const lastEquity = equityRows.at(-1) ? Number(equityRows.at(-1)!.equityValue) : null;
  const totalReturnPct = firstEquity !== null && lastEquity !== null && firstEquity !== 0 ? ((lastEquity - firstEquity) / firstEquity) * 100 : null;

  return {
    trades: tradeRows.map((t) => ({
      direction: t.direction as "LONG" | "SHORT",
      entryPrice: Number(t.entryPrice),
      exitPrice: t.exitPrice === null ? null : Number(t.exitPrice),
      quantity: Number(t.quantity),
      netPnl: t.netPnl === null ? null : Number(t.netPnl),
    })),
    netProfit: metric("NET_PROFIT"),
    commission,
    maxDrawdownPct: metric("MAX_DRAWDOWN_PCT"),
    totalReturnPct,
  };
}

export async function getTradingViewVerification(db: Database, id: string) {
  const [row] = await db.select().from(tradingviewVerifications).where(eq(tradingviewVerifications.id, id)).limit(1);
  return row;
}

export async function listTradingViewVerifications(db: Database, strategyVersionId: string) {
  return db.select().from(tradingviewVerifications).where(eq(tradingviewVerifications.strategyVersionId, strategyVersionId)).orderBy(desc(tradingviewVerifications.createdAt));
}

export async function getParityReportsForVerification(db: Database, tradingviewVerificationId: string) {
  return db.select().from(parityReports).where(eq(parityReports.tradingviewVerificationId, tradingviewVerificationId)).orderBy(desc(parityReports.createdAt));
}

export async function getReportUploadsForVerification(db: Database, tradingviewVerificationId: string) {
  return db.select().from(reportUploads).where(eq(reportUploads.tradingviewVerificationId, tradingviewVerificationId)).orderBy(reportUploads.createdAt);
}
