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

async function apiFetch<T>(path: string): Promise<T> {
  if (!DEV_USER_TOKEN || !DEV_ORGANISATION_ID) {
    throw new Error(
      "ARF_DEV_USER_TOKEN and ARF_DEV_ORGANISATION_ID must be set (apps/web/.env.local) until real Clerk session wiring lands.",
    );
  }

  const response = await fetch(`${API_URL}${path}`, {
    headers: {
      authorization: `Bearer ${DEV_USER_TOKEN}`,
      "x-organisation-id": DEV_ORGANISATION_ID,
    },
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
