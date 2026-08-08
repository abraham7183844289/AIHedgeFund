import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, type Database, schema } from "@arf-os/db";
import { requireOrganisationMembership } from "../../src/guard.js";
import { ForbiddenError, UnauthenticatedError } from "../../src/errors.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("requireOrganisationMembership (requires a live DATABASE_URL)", () => {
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

  async function seedOrgAndUser(role: "OWNER" | "ADMIN" | "MEMBER" = "MEMBER") {
    const orgId = createId<"OrganisationId">();
    const userId = createId<"UserId">();
    const clerkUserId = `clerk_user_${userId}`;
    orgIdsToClean.push(orgId);

    await db
      .insert(schema.organisations)
      .values({ id: orgId, name: "Guard Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "guard@example.com" });
    await db
      .insert(schema.memberships)
      .values({ id: createId<"MembershipId">(), organisationId: orgId, userId, role });

    return { orgId, userId, clerkUserId };
  }

  it("returns an AuthContext for a real member", async () => {
    const { orgId, userId, clerkUserId } = await seedOrgAndUser("ADMIN");
    const context = await requireOrganisationMembership(db, clerkUserId, orgId);
    expect(context).toEqual({ userId, organisationId: orgId, role: "ADMIN" });
  });

  it("rejects an unknown Clerk identity with UnauthenticatedError", async () => {
    const { orgId } = await seedOrgAndUser();
    await expect(requireOrganisationMembership(db, "clerk_user_does_not_exist", orgId)).rejects.toThrow(
      UnauthenticatedError,
    );
  });

  it("rejects a known user with no membership in the requested organisation", async () => {
    const { clerkUserId } = await seedOrgAndUser();
    const otherOrgId = createId<"OrganisationId">();
    orgIdsToClean.push(otherOrgId);
    await db
      .insert(schema.organisations)
      .values({ id: otherOrgId, name: "Other Org", clerkOrgId: `clerk_org_${otherOrgId}` });

    await expect(requireOrganisationMembership(db, clerkUserId, otherOrgId)).rejects.toThrow(
      ForbiddenError,
    );
  });

  it("rejects cross-tenant access — a member of org A cannot access org B", async () => {
    const { clerkUserId } = await seedOrgAndUser();
    const { orgId: orgB } = await seedOrgAndUser();

    await expect(requireOrganisationMembership(db, clerkUserId, orgB)).rejects.toThrow(ForbiddenError);
  });
});
