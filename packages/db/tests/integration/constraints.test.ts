import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { eq } from "drizzle-orm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createId } from "@arf-os/contracts";
import { createDatabase, type Database, schema } from "../../src/client.js";
import type { Pool } from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("constraints (requires a live DATABASE_URL)", () => {
  let db: Database;
  let pool: Pool;
  const orgIdsToClean: string[] = [];
  const idempotencyKeysToClean: string[] = [];

  beforeAll(async () => {
    ({ db, pool } = createDatabase(DATABASE_URL!));
    await migrate(db, { migrationsFolder: path.join(__dirname, "../../migrations") });
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
    while (idempotencyKeysToClean.length > 0) {
      const key = idempotencyKeysToClean.pop()!;
      await db.delete(schema.idempotencyRecords).where(eq(schema.idempotencyRecords.key, key));
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("cascades delete: removing an organisation removes its campaigns and strategies", async () => {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    const strategyId = createId<"StrategyId">();
    const strategyVersionId = createId<"StrategyVersionId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Test Org", clerkOrgId: `clerk_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Test Campaign",
      brief: "Testing cascade delete",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BTCUSDT"],
      allowedTimeframes: ["1h"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    await db.insert(schema.strategies).values({
      id: strategyId,
      organisationId: orgId,
      campaignId,
      name: "Test Strategy",
    });
    await db.insert(schema.strategyVersions).values({
      id: strategyVersionId,
      strategyId,
      versionNumber: 1,
      status: "RESEARCH_APPROVED",
      definitionHash: "sha256:test",
      changeReason: "initial version",
    });

    await db.delete(schema.organisations).where(eq(schema.organisations.id, orgId));
    orgIdsToClean.pop(); // already deleted, nothing left for afterEach to do

    const remainingCampaigns = await db
      .select()
      .from(schema.campaigns)
      .where(eq(schema.campaigns.id, campaignId));
    const remainingVersions = await db
      .select()
      .from(schema.strategyVersions)
      .where(eq(schema.strategyVersions.id, strategyVersionId));

    expect(remainingCampaigns).toHaveLength(0);
    expect(remainingVersions).toHaveLength(0);
  });

  it("enforces uniqueness on memberships (organisation_id, user_id)", async () => {
    const orgId = createId<"OrganisationId">();
    const userId = createId<"UserId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Dup Org", clerkOrgId: `clerk_${orgId}` });
    await db.insert(schema.users).values({ id: userId, clerkUserId: `clerk_${userId}`, email: "a@example.com" });
    await db.insert(schema.memberships).values({
      id: createId<"MembershipId">(),
      organisationId: orgId,
      userId,
      role: "MEMBER",
    });

    await expect(
      db.insert(schema.memberships).values({
        id: createId<"MembershipId">(),
        organisationId: orgId,
        userId,
        role: "ADMIN",
      }),
    ).rejects.toThrow();
  });

  it("enforces uniqueness on idempotency_records.key", async () => {
    const key = `test-key-${createId<"IdempotencyRecordId">()}`;
    idempotencyKeysToClean.push(key);

    await db.insert(schema.idempotencyRecords).values({
      id: createId<"IdempotencyRecordId">(),
      key,
      actorId: "test-actor",
      requestHash: "sha256:aaa",
    });

    await expect(
      db.insert(schema.idempotencyRecords).values({
        id: createId<"IdempotencyRecordId">(),
        key,
        actorId: "test-actor",
        requestHash: "sha256:bbb",
      }),
    ).rejects.toThrow();
  });

  it("enforces NOT NULL on strategy_versions.change_reason", async () => {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    const strategyId = createId<"StrategyId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "NN Org", clerkOrgId: `clerk_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "NN Campaign",
      brief: "Testing NOT NULL",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BTCUSDT"],
      allowedTimeframes: ["1h"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    await db.insert(schema.strategies).values({
      id: strategyId,
      organisationId: orgId,
      campaignId,
      name: "NN Strategy",
    });

    await expect(
      db.insert(schema.strategyVersions).values({
        id: createId<"StrategyVersionId">(),
        strategyId,
        versionNumber: 1,
        status: "RESEARCH_APPROVED",
        definitionHash: "sha256:test",
        // changeReason intentionally omitted
      } as never),
    ).rejects.toThrow();
  });
});
