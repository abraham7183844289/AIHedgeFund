import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, type Database } from "../../src/client.js";
import { organisations, campaigns, strategyVersions, strategyDefinitions } from "../../src/schema/index.js";
import {
  DuplicateStrategyDefinitionError,
  attachStrategyDefinition,
  createStrategy,
  createStrategyVersion,
  getLatestVersionNumber,
  getVersionLineage,
} from "../../src/registry.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("strategy registry (requires a live DATABASE_URL)", () => {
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

  async function seedStrategy() {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(organisations).values({ id: orgId, name: "Registry Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Registry Test Campaign",
      brief: "Testing the strategy registry",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BTCUSDT"],
      allowedTimeframes: ["1h"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, {
      organisationId: orgId,
      campaignId,
      name: "EMA Trend Continuation",
    });
    return { orgId, campaignId, strategyId };
  }

  it("createStrategyVersion starts at version 1 with a null status", async () => {
    const { strategyId } = await seedStrategy();

    const { id, versionNumber } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:v1",
      changeReason: "initial version",
    });

    expect(versionNumber).toBe(1);
    const [row] = await db.select().from(strategyVersions).where(eq(strategyVersions.id, id));
    expect(row?.status).toBeNull();
    expect(row?.parentVersionId).toBeNull();
  });

  it("increments version_number and requires lineage when branching from a parent", async () => {
    const { strategyId } = await seedStrategy();
    const v1 = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:v1",
      changeReason: "initial version",
    });

    await expect(
      createStrategyVersion(db, {
        strategyId,
        parentVersionId: v1.id,
        definitionHash: "sha256:v2",
        changeReason: "tightened stop loss",
        // lineage intentionally omitted
      }),
    ).rejects.toThrow(/lineage is required/);

    const v2 = await createStrategyVersion(db, {
      strategyId,
      parentVersionId: v1.id,
      definitionHash: "sha256:v2",
      changeReason: "tightened stop loss",
      lineage: {
        changeCategory: "risk_parameter",
        changedFields: ["risk.stopLoss.valueParameter"],
        evidenceIds: [],
      },
    });

    expect(v2.versionNumber).toBe(2);
    const lineage = await getVersionLineage(db, v2.id);
    expect(lineage?.parentVersionId).toBe(v1.id);
    expect(lineage?.changeCategory).toBe("risk_parameter");

    expect(await getLatestVersionNumber(db, strategyId)).toBe(2);
  });

  it("rolls back the version insert if the transaction fails partway (bad parent FK)", async () => {
    const { strategyId } = await seedStrategy();
    const before = await getLatestVersionNumber(db, strategyId);

    await expect(
      createStrategyVersion(db, {
        strategyId,
        parentVersionId: crypto.randomUUID(), // does not exist -> FK violation on strategy_lineage insert
        definitionHash: "sha256:bad",
        changeReason: "should not persist",
        lineage: { changeCategory: "test", changedFields: ["x"] },
      }),
    ).rejects.toThrow();

    expect(await getLatestVersionNumber(db, strategyId)).toBe(before);
  });

  it("attachStrategyDefinition allows exactly one definition per version", async () => {
    const { strategyId } = await seedStrategy();
    const v1 = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:v1",
      changeReason: "initial version",
    });

    await attachStrategyDefinition(db, {
      strategyVersionId: v1.id,
      sdl: { strategy: { name: "test" } },
      sdlHash: "sha256:sdl1",
    });

    await expect(
      attachStrategyDefinition(db, {
        strategyVersionId: v1.id,
        sdl: { strategy: { name: "replaced" } },
        sdlHash: "sha256:sdl2",
      }),
    ).rejects.toThrow(DuplicateStrategyDefinitionError);

    const rows = await db
      .select()
      .from(strategyDefinitions)
      .where(eq(strategyDefinitions.strategyVersionId, v1.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sdlHash).toBe("sha256:sdl1");
  });

  it("the database itself rejects UPDATE against strategy_versions", async () => {
    const { strategyId } = await seedStrategy();
    const v1 = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:original",
      changeReason: "initial version",
    });

    await db.execute(
      sql`UPDATE strategy_versions SET definition_hash = 'sha256:tampered' WHERE id = ${v1.id}`,
    );

    const [row] = await db.select().from(strategyVersions).where(eq(strategyVersions.id, v1.id));
    expect(row?.definitionHash).toBe("sha256:original");
  });

  it("the database itself rejects UPDATE against strategy_definitions", async () => {
    const { strategyId } = await seedStrategy();
    const v1 = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:original",
      changeReason: "initial version",
    });
    await attachStrategyDefinition(db, {
      strategyVersionId: v1.id,
      sdl: { schemaVersion: "1.0.0" },
      sdlHash: "sha256:sdl-original",
    });

    await db.execute(
      sql`UPDATE strategy_definitions SET sdl_hash = 'sha256:tampered' WHERE strategy_version_id = ${v1.id}`,
    );

    const [row] = await db.select().from(strategyDefinitions).where(eq(strategyDefinitions.strategyVersionId, v1.id));
    expect(row?.sdlHash).toBe("sha256:sdl-original");
  });
});
