/**
 * CLAUDE.md section 18.5: "Central typed API client. No direct database
 * access from the web app." Every fetch to apps/api goes through here.
 *
 * Auth: real Clerk session wiring (@clerk/nextjs) is not part of this
 * phase's scope (Strategy Library / Strategy Detail screens only) --
 * this reads a dev-mode identity from env vars, matching apps/api's
 * DevAuthProvider token scheme exactly ("clerkUserId::clerkOrgId").
 * Wiring real session cookies through to these headers is a documented
 * follow-up (see README's "Known limitations"), not silently faked past
 * this phase.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const DEV_USER_TOKEN = process.env.ARF_DEV_USER_TOKEN;
const DEV_ORGANISATION_ID = process.env.ARF_DEV_ORGANISATION_ID;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem: { title: string; detail?: string; code: string },
  ) {
    super(problem.detail ?? problem.title);
    this.name = "ApiError";
  }
}

interface ApiFetchOptions {
  method?: "GET" | "POST";
  body?: unknown;
  headers?: Record<string, string>;
}

async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  if (!DEV_USER_TOKEN || !DEV_ORGANISATION_ID) {
    throw new Error(
      "ARF_DEV_USER_TOKEN and ARF_DEV_ORGANISATION_ID must be set (apps/web/.env.local) until real Clerk session wiring lands.",
    );
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      authorization: `Bearer ${DEV_USER_TOKEN}`,
      "x-organisation-id": DEV_ORGANISATION_ID,
      ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
      ...options.headers,
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    cache: "no-store",
  });

  if (!response.ok) {
    const problem = await response.json().catch(() => ({ title: "Request failed", code: "UNKNOWN" }));
    throw new ApiError(response.status, problem);
  }

  return response.json() as Promise<T>;
}

export interface Campaign {
  id: string;
  name: string;
  brief: string;
  allowedMarkets: string[];
  allowedSymbols: string[];
  allowedTimeframes: string[];
  status: string;
  createdAt: string;
}

export interface Strategy {
  id: string;
  campaignId: string;
  name: string;
  createdAt: string;
}

export interface StrategyVersion {
  id: string;
  strategyId: string;
  versionNumber: number;
  status: string | null;
  definitionHash: string;
  pineSourceHash: string | null;
  manifestHash: string | null;
  changeReason: string;
  createdAt: string;
}

export interface StrategyDefinitionRow {
  id: string;
  strategyVersionId: string;
  sdl: unknown;
  sdlHash: string;
  createdAt: string;
}

export interface PineRevisionRow {
  id: string;
  strategyVersionId: string;
  pineVersion: number;
  sourceHash: string;
  sourceObjectKey: string;
  manifestObjectKey: string | null;
  humanReviewed: boolean;
  createdAt: string;
}

export interface StrategyLineageRow {
  id: string;
  strategyVersionId: string;
  parentVersionId: string | null;
  changeCategory: string;
  changedFields: string[];
  createdAt: string;
}

export interface StrategyDetail {
  strategy: Strategy;
  latestVersion: StrategyVersion | null;
  sdl: StrategyDefinitionRow | null;
  pineRevision: PineRevisionRow | null;
  lineage: StrategyLineageRow | null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export function listCampaigns(): Promise<Page<Campaign>> {
  return apiFetch("/v1/campaigns");
}

export function listStrategies(campaignId?: string): Promise<Page<Strategy>> {
  const query = campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : "";
  return apiFetch(`/v1/strategies${query}`);
}

export function getStrategyDetail(id: string): Promise<StrategyDetail> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(id)}`);
}

export interface BacktestRun {
  id: string;
  strategyVersionId: string;
  runnerType: string;
  runnerVersion: string;
  status: string;
  symbolId: string;
  timeframe: string;
  parameterSetId: string;
  errorCode: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface TradeRow {
  id: string;
  direction: string;
  entryTime: string;
  exitTime: string | null;
  entryPrice: string;
  exitPrice: string | null;
  quantity: string;
  grossPnl: string | null;
  fees: string;
  netPnl: string | null;
}

export interface EquityPointRow {
  barTime: string;
  equityValue: string;
}

export interface DrawdownPointRow {
  barTime: string;
  drawdownValue: string;
  drawdownPct: string;
}

export interface MetricSnapshotRow {
  metricName: string;
  value: string;
  unit: string;
}

export interface BacktestRunDetail {
  run: BacktestRun;
  trades: TradeRow[];
  equityPoints: EquityPointRow[];
  drawdownPoints: DrawdownPointRow[];
  metrics: MetricSnapshotRow[];
}

export function listBacktestRuns(strategyId: string): Promise<Page<BacktestRun>> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(strategyId)}/backtest-runs`);
}

export function getBacktestRunDetail(id: string): Promise<BacktestRunDetail> {
  return apiFetch(`/v1/backtest-runs/${encodeURIComponent(id)}`);
}

export function triggerBacktestRun(
  strategyId: string,
  params: { fastLength?: number; slowLength?: number },
  idempotencyKey: string,
): Promise<{ backtestRunId: string }> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(strategyId)}/backtest-runs`, {
    method: "POST",
    body: params,
    headers: { "idempotency-key": idempotencyKey },
  });
}

export interface ValidationReport {
  id: string;
  strategyVersionId: string;
  validatorUserId: string;
  robustnessTestIds: string[];
  promotionRecommendation: string;
  evidenceGrade: string;
  hardFailures: string[];
  softConcerns: string[];
  rejectionCase: string;
  unresolvedQuestions: string[];
  independentOfCreator: boolean;
  createdAt: string;
}

export function listValidationReports(strategyId: string): Promise<Page<ValidationReport>> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(strategyId)}/validation-reports`);
}

export function getValidationReportDetail(id: string): Promise<{ report: ValidationReport }> {
  return apiFetch(`/v1/validation-reports/${encodeURIComponent(id)}`);
}

export function requestValidationReport(strategyId: string, idempotencyKey: string): Promise<{ validationReportId: string }> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(strategyId)}/validation-reports`, {
    method: "POST",
    body: {},
    headers: { "idempotency-key": idempotencyKey },
  });
}

export interface TradingViewVerification {
  id: string;
  strategyVersionId: string;
  pineHash: string;
  symbol: string;
  timeframe: string;
  status: string;
  createdAt: string;
}

export interface ReportUploadRow {
  id: string;
  fileType: string;
  checksum: string;
  parseStatus: string;
  parseWarnings: string[];
  createdAt: string;
}

export interface ParityReportRow {
  id: string;
  status: string;
  toleranceVersion: string;
  closedTradeCountLocal: number;
  closedTradeCountReported: number | null;
  netProfitLocal: string;
  netProfitReported: string | null;
  commissionLocal: string | null;
  commissionReported: string | null;
  maxDrawdownLocal: string | null;
  maxDrawdownReported: string | null;
  totalReturnPctLocal: string | null;
  totalReturnPctReported: string | null;
  firstTradeMatches: boolean | null;
  lastTradeMatches: boolean | null;
  firstDivergence: string | null;
  createdAt: string;
}

export interface TradingViewVerificationDetail {
  verification: TradingViewVerification;
  reportUploads: ReportUploadRow[];
  parityReports: ParityReportRow[];
}

export function listTradingViewVerifications(strategyId: string): Promise<Page<TradingViewVerification>> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(strategyId)}/tradingview-verifications`);
}

export function getTradingViewVerificationDetail(id: string): Promise<TradingViewVerificationDetail> {
  return apiFetch(`/v1/tradingview-verifications/${encodeURIComponent(id)}`);
}

export function requestTradingViewVerification(
  strategyId: string,
  params: { performanceSummaryCsv: string; listOfTradesCsv: string },
  idempotencyKey: string,
): Promise<{ tradingviewVerificationId: string; parityReportId: string | null; rejectionReason: string | null }> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(strategyId)}/tradingview-verifications`, {
    method: "POST",
    body: params,
    headers: { "idempotency-key": idempotencyKey },
  });
}

export interface ForwardDeployment {
  id: string;
  strategyVersionId: string;
  status: string;
  symbol: string;
  timeframe: string;
  webhookToken: string;
  quantityModel: string;
  quantityValue: string;
  initialCapital: string;
  startedAt: string | null;
  pausedAt: string | null;
  completedAt: string | null;
  lastHeartbeatAt: string | null;
  lastSignalAt: string | null;
  createdAt: string;
}

export interface ForwardDeploymentHealth {
  status: string;
  healthStatus: "HEALTHY" | "STALE" | "N/A";
  lastHeartbeatAt: string | null;
  lastSignalAt: string | null;
}

export interface ForwardEquityPointRow {
  barTime: string;
  equityValue: string;
}

export function listForwardDeployments(strategyId: string): Promise<Page<ForwardDeployment>> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(strategyId)}/forward-deployments`);
}

export function getForwardDeploymentDetail(id: string): Promise<{ deployment: ForwardDeployment }> {
  return apiFetch(`/v1/forward-deployments/${encodeURIComponent(id)}`);
}

export function getForwardDeploymentHealth(id: string): Promise<ForwardDeploymentHealth> {
  return apiFetch(`/v1/forward-deployments/${encodeURIComponent(id)}/health`);
}

export function getForwardDeploymentEquity(id: string): Promise<Page<ForwardEquityPointRow>> {
  return apiFetch(`/v1/forward-deployments/${encodeURIComponent(id)}/equity`);
}

export function createForwardDeployment(
  strategyId: string,
  params: { quantityModel: "fixed" | "cash" | "percent_of_equity"; quantityValue: number; initialCapital: number },
  idempotencyKey: string,
): Promise<{ forwardDeploymentId: string; webhookToken: string }> {
  return apiFetch(`/v1/strategies/${encodeURIComponent(strategyId)}/forward-deployments`, {
    method: "POST",
    body: params,
    headers: { "idempotency-key": idempotencyKey },
  });
}

export function pauseForwardDeployment(id: string): Promise<{ status: string }> {
  return apiFetch(`/v1/forward-deployments/${encodeURIComponent(id)}/pause`, { method: "POST" });
}

export function completeForwardDeployment(id: string): Promise<{ status: string }> {
  return apiFetch(`/v1/forward-deployments/${encodeURIComponent(id)}/complete`, { method: "POST" });
}

export interface BenchmarkTaskRow {
  id: string;
  benchmarkSuiteId: string;
  name: string;
  taskInput: unknown;
  expectedOutput?: unknown;
  isHidden: boolean;
  createdAt: string;
}

export interface BenchmarkSuiteRow {
  id: string;
  role: string;
  name: string;
  description: string;
  createdAt: string;
  tasks: BenchmarkTaskRow[];
}

export interface PromptVersionRow {
  id: string;
  role: string;
  semanticVersion: string;
  contentHash: string;
  promptText: string;
  status: "DRAFT" | "CHALLENGER" | "APPROVED" | "DEPRECATED";
  benchmarkScore: string | null;
  approvedByUserId: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface ScorecardEntry {
  promptVersionId: string;
  semanticVersion: string;
  status: string;
  averageScore: number | null;
  sampleSize: number;
}

export function listBenchmarkSuitesForRole(role: string): Promise<{ items: BenchmarkSuiteRow[] }> {
  return apiFetch(`/v1/practice/roles/${encodeURIComponent(role)}/benchmark-suites`);
}

export function listPromptVersionsForRole(role: string): Promise<{ items: PromptVersionRow[] }> {
  return apiFetch(`/v1/practice/roles/${encodeURIComponent(role)}/prompt-versions`);
}

export function getScorecardForRole(role: string): Promise<{ items: ScorecardEntry[] }> {
  return apiFetch(`/v1/practice/roles/${encodeURIComponent(role)}/scorecard`);
}

export function createPromptVersion(params: { role: string; semanticVersion: string; promptText: string }): Promise<{ promptVersionId: string }> {
  return apiFetch("/v1/practice/prompt-versions", { method: "POST", body: params });
}

export function markPromptVersionAsChallenger(id: string): Promise<{ status: string }> {
  return apiFetch(`/v1/practice/prompt-versions/${encodeURIComponent(id)}/challenger`, { method: "POST" });
}

export function submitPracticeRun(
  benchmarkTaskId: string,
  params: { promptVersionId: string; candidateOutput: unknown },
  idempotencyKey: string,
): Promise<{ practiceRunId: string; score: number; matchedFields: string[]; mismatchedFields: string[] }> {
  return apiFetch(`/v1/practice/benchmark-tasks/${encodeURIComponent(benchmarkTaskId)}/runs`, {
    method: "POST",
    body: params,
    headers: { "idempotency-key": idempotencyKey },
  });
}

export function decidePromptPromotion(
  params: { challengerPromptVersionId: string; decision: "PROMOTED" | "REJECTED" },
  idempotencyKey: string,
): Promise<{ promptPromotionId: string }> {
  return apiFetch("/v1/practice/prompt-promotions", {
    method: "POST",
    body: params,
    headers: { "idempotency-key": idempotencyKey },
  });
}

export interface PortfolioCandidate {
  strategyId: string;
  strategyName: string;
  strategyVersionId: string;
  versionNumber: number;
  backtestRunId: string | null;
  symbol: string | null;
}

export interface CorrelationMatrixEntry {
  a: string;
  b: string;
  status: "OK" | "INSUFFICIENT_DATA";
  correlation: number | null;
  sampleSize: number;
}

export interface ConcentrationEntry {
  key: string;
  count: number;
  sharePct: number;
}

export interface PortfolioSnapshot {
  id: string;
  organisationId: string;
  name: string;
  strategyVersionIds: string[];
  correlationMatrix: CorrelationMatrixEntry[];
  symbolConcentration: ConcentrationEntry[];
  generatedByUserId: string;
  createdAt: string;
}

export function listPortfolioCandidates(): Promise<{ items: PortfolioCandidate[] }> {
  return apiFetch("/v1/portfolio/candidates");
}

export function listPortfolioSnapshots(): Promise<{ items: PortfolioSnapshot[] }> {
  return apiFetch("/v1/portfolio/snapshots");
}

export function getPortfolioSnapshotDetail(id: string): Promise<{ snapshot: PortfolioSnapshot }> {
  return apiFetch(`/v1/portfolio/snapshots/${encodeURIComponent(id)}`);
}

export function createPortfolioSnapshot(
  params: { name: string; strategyVersionIds: string[] },
  idempotencyKey: string,
): Promise<{ portfolioSnapshotId: string }> {
  return apiFetch("/v1/portfolio/snapshots", {
    method: "POST",
    body: params,
    headers: { "idempotency-key": idempotencyKey },
  });
}
