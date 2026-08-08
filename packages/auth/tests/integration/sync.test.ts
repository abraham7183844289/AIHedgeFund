import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createDatabase, type Database, schema } from "@arf-os/db";
import { removeMembership, syncMembership, syncOrganisation, syncUser } from "../../src/sync.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("sync.ts idempotent upserts (requires a live DATABASE_URL)", () => {
  let db: Database;
  const clerkUserIdsToClean: string[] = [];
  const clerkOrgIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (clerkOrgIdsToClean.length > 0) {
      const id = clerkOrgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.clerkOrgId, id));
    }
    while (clerkUserIdsToClean.length > 0) {
      const id = clerkUserIdsToClean.pop()!;
      await db.delete(schema.users).where(eq(schema.users.clerkUserId, id));
    }
  });

  it("syncUser is idempotent: syncing twice does not duplicate, second sync updates fields", async () => {
    const clerkUserId = `clerk_user_sync_test_${Date.now()}`;
    clerkUserIdsToClean.push(clerkUserId);

    await syncUser(db, { clerkUserId, email: "first@example.com", displayName: "First Name" });
    await syncUser(db, { clerkUserId, email: "second@example.com", displayName: "Second Name" });

    const rows = await db.select().from(schema.users).where(eq(schema.users.clerkUserId, clerkUserId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.email).toBe("second@example.com");
    expect(rows[0]?.displayName).toBe("Second Name");
  });

  it("syncOrganisation is idempotent", async () => {
    const clerkOrgId = `clerk_org_sync_test_${Date.now()}`;
    clerkOrgIdsToClean.push(clerkOrgId);

    await syncOrganisation(db, { clerkOrgId, name: "First Org Name" });
    await syncOrganisation(db, { clerkOrgId, name: "Renamed Org" });

    const rows = await db
      .select()
      .from(schema.organisations)
      .where(eq(schema.organisations.clerkOrgId, clerkOrgId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("Renamed Org");
  });

  it("syncMembership is idempotent and removeMembership cleans up", async () => {
    const clerkUserId = `clerk_user_membership_${Date.now()}`;
    const clerkOrgId = `clerk_org_membership_${Date.now()}`;
    clerkUserIdsToClean.push(clerkUserId);
    clerkOrgIdsToClean.push(clerkOrgId);

    await syncUser(db, { clerkUserId, email: "member@example.com" });
    await syncOrganisation(db, { clerkOrgId, name: "Membership Org" });

    await syncMembership(db, { clerkUserId, clerkOrgId, role: "MEMBER" });
    await syncMembership(db, { clerkUserId, clerkOrgId, role: "ADMIN" });

    const [user] = await db.select().from(schema.users).where(eq(schema.users.clerkUserId, clerkUserId));
    const [organisation] = await db
      .select()
      .from(schema.organisations)
      .where(eq(schema.organisations.clerkOrgId, clerkOrgId));

    const membershipRows = await db
      .select()
      .from(schema.memberships)
      .where(
        and(
          eq(schema.memberships.userId, user!.id),
          eq(schema.memberships.organisationId, organisation!.id),
        ),
      );
    expect(membershipRows).toHaveLength(1);
    expect(membershipRows[0]?.role).toBe("ADMIN");

    await removeMembership(db, { clerkUserId, clerkOrgId });
    const afterRemoval = await db
      .select()
      .from(schema.memberships)
      .where(
        and(
          eq(schema.memberships.userId, user!.id),
          eq(schema.memberships.organisationId, organisation!.id),
        ),
      );
    expect(afterRemoval).toHaveLength(0);
  });
});
