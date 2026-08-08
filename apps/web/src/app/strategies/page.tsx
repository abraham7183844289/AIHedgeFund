import { listCampaigns, listStrategies } from "@/lib/api-client";
import { CampaignFilter } from "./campaign-filter";

/**
 * CLAUDE.md section 18.2's Strategy Library screen. Filters are limited
 * to what apps/api's GET /v1/strategies actually supports server-side
 * (campaignId) -- section 18.2 also names state/market/timeframe/
 * evidence-parity/date filters, but building UI controls for filters
 * the API can't apply would be exactly the "fake data" CLAUDE_CODE_
 * BUILD_PROMPT.md warns against. Documented as a known gap (README),
 * not silently omitted.
 */
export default async function StrategyLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ campaignId?: string }>;
}) {
  const { campaignId } = await searchParams;
  const [campaignsPage, strategiesPage] = await Promise.all([listCampaigns(), listStrategies(campaignId)]);

  return (
    <div>
      <h1 className="page-title">Strategy Library</h1>

      <CampaignFilter campaigns={campaignsPage.items} selectedCampaignId={campaignId} />

      {strategiesPage.items.length === 0 ? (
        <div className="empty-state">
          {campaignId ? "This campaign has no strategies yet." : "No strategies yet. Create a campaign and strategy to get started."}
        </div>
      ) : (
        <ul className="strategy-list">
          {strategiesPage.items.map((strategy) => (
            <li key={strategy.id}>
              <a className="strategy-card" href={`/strategies/${strategy.id}`}>
                <div className="strategy-card__name">{strategy.name}</div>
                <div className="strategy-card__meta">Created {new Date(strategy.createdAt).toLocaleDateString()}</div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
