import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, type Database } from "../../src/client.js";
import { organisations, campaigns, users, validationReports } from "../../src/schema/index.js";
import { createStrategy, createStrategyVersion } from "../../src/registry.js";

const DATABASE_URL = process.env.DATABASE_URL;

/**
 * Migration 0011 (packages/db/migrations/0011_validation_reports_append_only.sql)
 * adds a Postgres RULE that no-ops UPDATE against validation_reports,
 * mirroring the same append-only pattern already proven for audit_events
 * (tests/integration/audit.test.ts) and strategy_versions/
 * strategy_definitions (registry.test.ts). This test proves the database
 * itself enforces it -- not just that application code declines to call
 * UPDATE.
 */
describe.skipIf(!DATABASE_URL)("validation_reports append-only enforcement (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];
  const userIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(organisations).where(eq(organisations.id, id));
    }
    while (userIdsToClean.length > 0) {
      const id = userIdsToClean.pop()!;
      await db.delete(users).where(eq(users.id, id));
    }
  });

  it("the database itself rejects UPDATE against validation_reports", async () => {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    const userId = createId<"UserId">();
    orgIdsToClean.push(orgId);
    userIdsToClean.push(userId);

    await db.insert(organisations).values({ id: orgId, name: "Validation Reports Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(users).values({ id: userId, clerkUserId: `clerk_user_${userId}`, email: `${userId}@example.com` });
    await db.insert(campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Validation Reports Test Campaign",
      brief: "Testing validation_reports append-only enforcement",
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

    const reportId = createId<"ValidationReportId">();
    await db.insert(validationReports).values({
      id: reportId,
      strategyVersionId,
      validatorUserId: userId,
      promotionRecommendation: "INSUFFICIENT_EVIDENCE",
      evidenceGrade: "F",
      rejectionCase: "original rejection case",
      independentOfCreator: true,
    });

    await db.execute(
      sql`UPDATE validation_reports SET rejection_case = 'tampered', evidence_grade = 'A' WHERE id = ${reportId}`,
    );

    const [row] = await db.select().from(validationReports).where(eq(validationReports.id, reportId));
    expect(row?.rejectionCase).toBe("original rejection case");
    expect(row?.evidenceGrade).toBe("F");
  });
});
