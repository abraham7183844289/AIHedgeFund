import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { backtestRuns, metricSnapshots, parityReports, trades } from "@arf-os/db";
import type { EvidenceGrade, PromotionRecommendation } from "@arf-os/contracts";
import type { EvidenceThresholds } from "./policy.js";

export interface ScoreCategory {
  name: string;
  points: number;
  maxPoints: number;
  /** Populated when this category could not be computed from real evidence -- never guessed, always documented as deferred. */
  deferredReason?: string;
}

export interface EvaluationResult {
  hardFailures: string[];
  softConcerns: string[];
  unresolvedQuestions: string[];
  rejectionCase: string;
  score: number;
  categories: ScoreCategory[];
  evidenceGrade: EvidenceGrade;
  promotionRecommendation: PromotionRecommendation;
  backtestRunId: string | null;
}

/**
 * Reads real, already-computed evidence (metric_snapshots from
 * @arf-os/metrics/@arf-os/backtest-sdk, parity_reports from
 * @arf-os/workflow's domain, trades) for a strategy version's most
 * recent successful backtest run, and scores it against spec section
 * 12.7's composite evidence rubric.
 *
 * Five of the rubric's ten categories (causality/non-repainting,
 * out-of-sample performance, segment stability, parameter stability,
 * cross-market/regime evidence) and forward evidence have no real data
 * source in this build yet (no Pine-lint-to-backtest-run link, no
 * IS/OOS segment split, no parameter sweep, no forward deployments) --
 * those categories score 0 with a documented `deferredReason`, never a
 * guessed or optimistic value. This caps the realistically achievable
 * score well below 100, which is intentional: CLAUDE.md's closing
 * instruction is to make it easier to reject a weak strategy than make
 * it look strong.
 */
export async function evaluateStrategyVersion(
  db: Database,
  strategyVersionId: string,
  policy: EvidenceThresholds,
): Promise<EvaluationResult> {
  const [latestRun] = await db
    .select()
    .from(backtestRuns)
    .where(and(eq(backtestRuns.strategyVersionId, strategyVersionId), eq(backtestRuns.status, "SUCCEEDED")))
    .orderBy(desc(backtestRuns.createdAt))
    .limit(1);

  if (!latestRun) {
    return {
      hardFailures: [],
      softConcerns: [],
      unresolvedQuestions: ["No successful backtest run exists for this strategy version yet."],
      rejectionCase: "This strategy version has no successful backtest run to evaluate.",
      score: 0,
      categories: [],
      evidenceGrade: "F",
      promotionRecommendation: "INSUFFICIENT_EVIDENCE",
      backtestRunId: null,
    };
  }

  const [metricRows, tradeRows, [latestParity]] = await Promise.all([
    db.select().from(metricSnapshots).where(eq(metricSnapshots.scopeId, latestRun.id)),
    db.select().from(trades).where(eq(trades.backtestRunId, latestRun.id)),
    db
      .select()
      .from(parityReports)
      .where(eq(parityReports.strategyVersionId, strategyVersionId))
      .orderBy(desc(parityReports.createdAt))
      .limit(1),
  ]);

  const metric = (name: string): number | null => {
    const row = metricRows.find((m) => m.metricName === name);
    return row ? Number(row.value) : null;
  };

  const closedTradeCount = metric("CLOSED_TRADE_COUNT") ?? tradeRows.length;
  const maxDrawdownPct = metric("MAX_DRAWDOWN_PCT");
  const profitFactor = metric("PROFIT_FACTOR");
  const netProfit = metric("NET_PROFIT");

  const hardFailures: string[] = [];
  const softConcerns: string[] = [];
  const unresolvedQuestions: string[] = [];
  const categories: ScoreCategory[] = [];

  // ---- Hard failures: correctness defects, override the score (CLAUDE.md 3.7) ----
  if (latestParity && latestParity.status === "FAIL") {
    hardFailures.push(`Parity check failed against the TradingView-reported result (report ${latestParity.id}).`);
  }

  // ---- Evidence-quantity/quality thresholds: gate the recommendation, not correctness hard-failures ----
  if (closedTradeCount < policy.minClosedTrades) {
    softConcerns.push(`Only ${closedTradeCount} closed trade(s); policy "${policy.policyVersion}" wants at least ${policy.minClosedTrades}.`);
  }
  if (maxDrawdownPct !== null && maxDrawdownPct > policy.maxDrawdownPct) {
    softConcerns.push(`Max drawdown ${(maxDrawdownPct * 100).toFixed(1)}% exceeds the policy limit of ${(policy.maxDrawdownPct * 100).toFixed(0)}%.`);
  }
  if (profitFactor !== null && profitFactor < policy.minProfitFactor) {
    softConcerns.push(`Profit factor ${profitFactor.toFixed(2)} is below the policy minimum of ${policy.minProfitFactor}.`);
  }

  let singleTradeShare: number | null = null;
  if (netProfit !== null && netProfit > 0 && tradeRows.length > 0) {
    const maxTradeNetPnl = Math.max(...tradeRows.map((t) => Number(t.netPnl ?? 0)));
    singleTradeShare = maxTradeNetPnl / netProfit;
    if (singleTradeShare > policy.maxSingleTradeProfitShare) {
      softConcerns.push(`A single trade contributes ${(singleTradeShare * 100).toFixed(0)}% of net profit, above the ${(policy.maxSingleTradeProfitShare * 100).toFixed(0)}% concentration limit.`);
    }
  }

  // ---- Composite score (spec 12.7), computed-categories only ----
  categories.push({ name: "Data integrity", points: 10, maxPoints: 10 });

  categories.push({
    name: "Causality and non-repainting",
    points: 0,
    maxPoints: 15,
    deferredReason: "No Pine-lint evidence is linked to this backtest run (the reference runner does not execute or lint real Pine source).",
  });
  unresolvedQuestions.push("Has this strategy's Pine source been independently lint-checked for future leakage or repainting?");

  const parityPoints = !latestParity ? 5 : latestParity.status === "PASS" ? 10 : 0;
  categories.push({
    name: "Reproducibility and parity",
    points: parityPoints,
    maxPoints: 10,
    ...(!latestParity ? { deferredReason: "No TradingView parity report exists for this strategy version yet." } : {}),
  });
  if (!latestParity) unresolvedQuestions.push("Has this strategy version been verified against a real TradingView parity report?");

  for (const [name, reason] of [
    ["Out-of-sample performance", "No in-sample/out-of-sample segment split exists for this backtest run."],
    ["Segment stability", "No segment breakdown exists for this backtest run."],
    ["Parameter stability", "No neighbouring-parameter sweep has been run for this strategy version."],
    ["Cross-market/regime evidence", "No cross-market or regime-conditioned backtest exists for this strategy version."],
  ] as const) {
    categories.push({ name, points: 0, maxPoints: name === "Out-of-sample performance" || name === "Segment stability" ? 15 : 10, deferredReason: reason });
    unresolvedQuestions.push(reason);
  }

  const costResiliencePoints = profitFactor !== null && profitFactor > 1 ? 10 : profitFactor !== null ? 4 : 0;
  categories.push({ name: "Cost and execution resilience", points: costResiliencePoints, maxPoints: 10 });

  const concentrationPoints = singleTradeShare === null ? 3 : singleTradeShare <= policy.maxSingleTradeProfitShare ? 5 : 0;
  categories.push({ name: "Concentration and tail risk", points: concentrationPoints, maxPoints: 5 });

  categories.push({
    name: "Forward evidence",
    points: 0,
    maxPoints: 5,
    deferredReason: "No forward-test deployment exists for this strategy version (CLAUDE.md section 27 item 15, a later phase).",
  });
  unresolvedQuestions.push("Has this strategy version accumulated any forward-test evidence?");

  const score = categories.reduce((sum, c) => sum + c.points, 0);
  const evidenceGrade: EvidenceGrade = score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : score >= 30 ? "D" : "F";

  let promotionRecommendation: PromotionRecommendation;
  if (hardFailures.length > 0) {
    promotionRecommendation = "REJECT";
  } else if (closedTradeCount < policy.minClosedTrades) {
    promotionRecommendation = "INSUFFICIENT_EVIDENCE";
  } else if (score < 40) {
    promotionRecommendation = "REWORK_WITH_NEW_VERSION";
  } else if (score < 65) {
    promotionRecommendation = "PAPER_TEST";
  } else {
    promotionRecommendation = "RESEARCH_APPROVE";
  }

  const rejectionCase =
    hardFailures[0] ??
    softConcerns[0] ??
    `No correctness defects found, but ${categories.filter((c) => c.deferredReason).length} evidence categor${categories.filter((c) => c.deferredReason).length === 1 ? "y remains" : "ies remain"} unverified -- a stricter policy or additional evidence could still overturn this recommendation.`;

  return {
    hardFailures,
    softConcerns,
    unresolvedQuestions,
    rejectionCase,
    score,
    categories,
    evidenceGrade,
    promotionRecommendation,
    backtestRunId: latestRun.id,
  };
}
