import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createId, exampleStrategyDefinition } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { deriveManifestFromDefinition } from "../../src/manifest.js";
import { generatePineBoilerplate } from "../../src/templates.js";
import { hashPineSource } from "../../src/hash.js";
import { createPineRevision, getLatestPineRevision, PineLintError } from "../../src/store.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("createPineRevision (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
  });

  async function seedStrategyVersion() {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Pine Store Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Pine Store Test Campaign",
      brief: "Testing pine revision storage",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BYBIT:BTCUSDT.P"],
      allowedTimeframes: ["60"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "EMA Trend Continuation" });
    const { id: strategyVersionId } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:test-definition",
      changeReason: "initial version",
    });
    return { strategyVersionId };
  }

  function buildCleanRevision() {
    const manifest = deriveManifestFromDefinition(exampleStrategyDefinition, {
      title: exampleStrategyDefinition.strategy.name,
      shortTitle: "ARF",
      initialCapital: 10000,
      currency: "USD",
      segment: { startDate: "2018-01-01T00:00:00Z", endDate: "2099-01-01T00:00:00Z" },
    });
    const sourceHash = hashPineSource(`${exampleStrategyDefinition.strategy.name}-store-test`);
    const source = generatePineBoilerplate({ definition: exampleStrategyDefinition, manifest, sourceHash });
    return { manifest, source, sourceHash };
  }

  it("stores a clean revision at pineVersion 1 and returns no warnings-as-errors", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    const { manifest, source, sourceHash: declaredIdentity } = buildCleanRevision();

    const result = await createPineRevision(db, {
      strategyVersionId,
      source,
      manifest,
      sourceObjectKey: `pine/${strategyVersionId}/v1.pine`,
      declaredIdentity,
    });

    expect(result.pineVersion).toBe(1);
    expect(result.sourceHash).toMatch(/^sha256:[a-f0-9]{64}$/);

    const [row] = await db.select().from(schema.pineRevisions).where(eq(schema.pineRevisions.id, result.id));
    expect(row?.strategyVersionId).toBe(strategyVersionId);
    expect(row?.sourceHash).toBe(result.sourceHash);
    expect(row?.humanReviewed).toBe(false);
  });

  it("increments pineVersion across multiple revisions for the same strategy version", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    const { manifest, source, sourceHash } = buildCleanRevision();

    const first = await createPineRevision(db, { strategyVersionId, source, manifest, sourceObjectKey: "pine/v1.pine", declaredIdentity: sourceHash });
    const second = await createPineRevision(db, { strategyVersionId, source, manifest, sourceObjectKey: "pine/v2.pine", declaredIdentity: sourceHash });

    expect(first.pineVersion).toBe(1);
    expect(second.pineVersion).toBe(2);

    const latest = await getLatestPineRevision(db, strategyVersionId);
    expect(latest?.pineVersion).toBe(2);
    expect(latest?.sourceObjectKey).toBe("pine/v2.pine");
  });

  it("rejects a revision with hard lint errors and stores nothing", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    const { manifest } = buildCleanRevision();
    const brokenSource = `strategy("no cost model")`;

    await expect(
      createPineRevision(db, { strategyVersionId, source: brokenSource, manifest, sourceObjectKey: "pine/broken.pine" }),
    ).rejects.toBeInstanceOf(PineLintError);

    const latest = await getLatestPineRevision(db, strategyVersionId);
    expect(latest).toBeUndefined();
  });

  it("the database itself rejects UPDATE against pine_revisions", async () => {
    const { strategyVersionId } = await seedStrategyVersion();
    const { manifest, source, sourceHash } = buildCleanRevision();
    const result = await createPineRevision(db, { strategyVersionId, source, manifest, sourceObjectKey: "pine/original.pine", declaredIdentity: sourceHash });

    await db.execute(sql`UPDATE pine_revisions SET source_object_key = 'pine/tampered.pine' WHERE id = ${result.id}`);

    const [row] = await db.select().from(schema.pineRevisions).where(eq(schema.pineRevisions.id, result.id));
    expect(row?.sourceObjectKey).toBe("pine/original.pine");
  });
});
