import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, type Database } from "../../src/client.js";
import { organisations, campaigns, parityReports } from "../../src/schema/index.js";
import { createStrategy, createStrategyVersion } from "../../src/registry.js";

const DATABASE_URL = process.env.DATABASE_URL;

/**
 * Migration 0013 (packages/db/migrations/0013_parity_reports_append_only.sql)
 * adds a Postgres RULE that no-ops UPDATE against parity_reports,
 * mirroring the same pattern already proven for audit_events,
 * strategy_versions, and validation_reports.
 */
describe.skipIf(!DATABASE_URL)("parity_reports append-only enforcement (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(organisations).where(eq(organisations.id, id));
    }
  });

  it("the database itself rejects UPDATE against parity_reports", async () => {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(organisations).values({ id: orgId, name: "Parity Reports Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Parity Reports Test Campaign",
      brief: "Testing parity_reports append-only enforcement",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BTCUSDT"],
      allowedTimeframes: ["1h"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Append-Only Test Strategy" });
    const { id: strategyVersionId } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:v1",
      changeReason: "initial version",
    });

    const reportId = createId<"ParityReportId">();
    await db.insert(parityReports).values({
      id: reportId,
      strategyVersionId,
      status: "PASS",
      toleranceVersion: "default-parity-v1",
      closedTradeCountLocal: 5,
      netProfitLocal: "100.00000000",
    });

    await db.execute(sql`UPDATE parity_reports SET status = 'FAIL', first_divergence = 'tampered' WHERE id = ${reportId}`);

    const [row] = await db.select().from(parityReports).where(eq(parityReports.id, reportId));
    expect(row?.status).toBe("PASS");
    expect(row?.firstDivergence).toBeNull();
  });
});
