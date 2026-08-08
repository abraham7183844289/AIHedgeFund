import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, type Database } from "../../src/client.js";
import { organisations, portfolioSnapshots } from "../../src/schema/index.js";

const DATABASE_URL = process.env.DATABASE_URL;

/**
 * Migration 0020 (packages/db/migrations/0020_portfolio_snapshots_append_only.sql)
 * blocks UPDATE against portfolio_snapshots -- same pattern already
 * proven for practice_runs/prompt_promotions (migration 0018).
 */
describe.skipIf(!DATABASE_URL)("portfolio_snapshots append-only enforcement (requires a live DATABASE_URL)", () => {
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

  it("the database itself rejects UPDATE against portfolio_snapshots", async () => {
    const orgId = createId<"OrganisationId">();
    orgIdsToClean.push(orgId);
    await db.insert(organisations).values({ id: orgId, name: "Portfolio Test Org", clerkOrgId: `clerk_org_${orgId}` });

    const snapshotId = createId<"PortfolioSnapshotId">();
    await db.insert(portfolioSnapshots).values({
      id: snapshotId,
      organisationId: orgId,
      name: "Append-only test snapshot",
      strategyVersionIds: [],
      correlationMatrix: [],
      symbolConcentration: [],
      generatedByUserId: createId<"UserId">(),
    });

    await db.execute(sql`UPDATE portfolio_snapshots SET name = 'tampered' WHERE id = ${snapshotId}`);
    const [row] = await db.select().from(portfolioSnapshots).where(eq(portfolioSnapshots.id, snapshotId));
    expect(row?.name).toBe("Append-only test snapshot");
  });
});
