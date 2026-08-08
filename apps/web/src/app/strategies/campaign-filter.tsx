"use client";

import type { Campaign } from "@/lib/api-client";

/** Client Component: Server Components can't attach event handlers, even to plain DOM elements. */
export function CampaignFilter({ campaigns, selectedCampaignId }: { campaigns: Campaign[]; selectedCampaignId?: string | undefined }) {
  return (
    <form className="filter-bar" method="get">
      <label htmlFor="campaignId">Campaign</label>
      <select
        id="campaignId"
        name="campaignId"
        defaultValue={selectedCampaignId ?? ""}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        <option value="">All campaigns</option>
        {campaigns.map((campaign) => (
          <option key={campaign.id} value={campaign.id}>
            {campaign.name}
          </option>
        ))}
      </select>
    </form>
  );
}
