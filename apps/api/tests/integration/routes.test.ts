import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createId, exampleStrategyDefinition } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { deriveManifestFromDefinition, generatePineBoilerplate, hashPineSource, createPineRevision } from "@arf-os/pine";
import { buildServer } from "../../src/server.js";
import { DevAuthProvider } from "../../src/dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("apps/api routes (requires a live DATABASE_URL)", () => {
  let db: Database;
  let app: FastifyInstance;
  const orgIdsToClean: string[] = [];

  beforeAll(async () => {
    ({ db } = createDatabase(DATABASE_URL!));
    app = await buildServer({ db, authProvider: new DevAuthProvider(), corsOrigins: ["*"] });
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
  });

  async function seedMember() {
    const orgId = createId<"OrganisationId">();
    const otherOrgId = createId<"OrganisationId">();
    const userId = createId<"UserId">();
    const clerkUserId = `clerk_user_${userId}`;
    orgIdsToClean.push(orgId);
    orgIdsToClean.push(otherOrgId);

    await db.insert(schema.organisations).values([
      { id: orgId, name: "API Test Org", clerkOrgId: `clerk_org_${orgId}` },
      { id: otherOrgId, name: "Other Org", clerkOrgId: `clerk_org_${otherOrgId}` },
    ]);
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "member@example.com" });
    await db.insert(schema.memberships).values({
      id: createId<"MembershipId">(),
      organisationId: orgId,
      userId,
      role: "MEMBER",
    });

    return { orgId, otherOrgId, clerkUserId, token: clerkUserId };
  }

  async function seedCampaignAndStrategy(orgId: string) {
    const campaignId = createId<"CampaignId">();
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "API Test Campaign",
      brief: "Testing the API",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BTCUSDT"],
      allowedTimeframes: ["1h"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Test Strategy" });
    return { campaignId, strategyId };
  }

  it("rejects a request with no Authorization header", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/campaigns", headers: { "x-organisation-id": createId<"OrganisationId">() } });
    expect(response.statusCode).toBe(401);
  });

  it("rejects a member's request for an organisation they don't belong to", async () => {
    const { otherOrgId, token } = await seedMember();
    const response = await app.inject({
      method: "GET",
      url: "/v1/campaigns",
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": otherOrgId },
    });
    expect(response.statusCode).toBe(403);
  });

  it("lists campaigns scoped to the caller's organisation", async () => {
    const { orgId, token } = await seedMember();
    await seedCampaignAndStrategy(orgId);

    const response = await app.inject({
      method: "GET",
      url: "/v1/campaigns",
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.items).toHaveLength(1);
    expect(body.items[0].name).toBe("API Test Campaign");
    expect(body.nextCursor).toBeNull();
  });

  it("returns 404 for a strategy that exists but belongs to a different organisation", async () => {
    const { orgId, token } = await seedMember();
    const other = await seedMember();
    const { strategyId } = await seedCampaignAndStrategy(other.orgId);

    const response = await app.inject({
      method: "GET",
      url: `/v1/strategies/${strategyId}`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
    });
    expect(response.statusCode).toBe(404);
  });

  it("returns strategy detail with null related evidence when none has been attached yet", async () => {
    const { orgId, token } = await seedMember();
    const { strategyId } = await seedCampaignAndStrategy(orgId);

    const response = await app.inject({
      method: "GET",
      url: `/v1/strategies/${strategyId}`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.strategy.id).toBe(strategyId);
    expect(body.latestVersion).toBeNull();
    expect(body.sdl).toBeNull();
    expect(body.pineRevision).toBeNull();
  });

  it("returns strategy detail with the latest version's SDL and Pine revision attached", async () => {
    const { orgId, token } = await seedMember();
    const { strategyId } = await seedCampaignAndStrategy(orgId);
    const { id: strategyVersionId } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:test-definition",
      changeReason: "initial version",
    });
    await db.insert(schema.strategyDefinitions).values({
      id: createId<"StrategyDefinitionId">(),
      strategyVersionId,
      sdl: exampleStrategyDefinition,
      sdlHash: "sha256:test-sdl",
    });

    const manifest = deriveManifestFromDefinition(exampleStrategyDefinition, {
      title: exampleStrategyDefinition.strategy.name,
      shortTitle: "ARF",
      initialCapital: 10000,
      currency: "USD",
      segment: { startDate: "2018-01-01T00:00:00Z", endDate: "2099-01-01T00:00:00Z" },
    });
    const declaredIdentity = hashPineSource("api-integration-test");
    const source = generatePineBoilerplate({ definition: exampleStrategyDefinition, manifest, sourceHash: declaredIdentity });
    const revision = await createPineRevision(db, {
      strategyVersionId,
      source,
      manifest,
      sourceObjectKey: `pine/${strategyVersionId}/v1.pine`,
      declaredIdentity,
    });

    const response = await app.inject({
      method: "GET",
      url: `/v1/strategies/${strategyId}`,
      headers: { authorization: `Bearer ${token}`, "x-organisation-id": orgId },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.latestVersion.id).toBe(strategyVersionId);
    expect(body.sdl.sdlHash).toBe("sha256:test-sdl");
    expect(body.pineRevision.sourceHash).toBe(revision.sourceHash);
  });
});
