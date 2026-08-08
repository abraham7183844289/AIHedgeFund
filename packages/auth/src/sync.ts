import { and, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { memberships, organisations, users } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import type { MembershipRole } from "./context.js";

/**
 * Idempotent upserts from Clerk identity data into packages/db, keyed on
 * the unique clerk_user_id / clerk_org_id / (organisation_id, user_id)
 * indexes already in packages/db/src/schema/identity.ts. Clerk webhooks
 * are not guaranteed exactly-once delivery (CLAUDE.md section 3.6), so a
 * replayed event must never create a duplicate row.
 */

export async function syncUser(
  db: Database,
  input: { clerkUserId: string; email: string; displayName?: string | null },
): Promise<void> {
  await db
    .insert(users)
    .values({
      id: createId<"UserId">(),
      clerkUserId: input.clerkUserId,
      email: input.email,
      displayName: input.displayName ?? null,
    })
    .onConflictDoUpdate({
      target: users.clerkUserId,
      set: { email: input.email, displayName: input.displayName ?? null, updatedAt: new Date() },
    });
}

export async function syncOrganisation(
  db: Database,
  input: { clerkOrgId: string; name: string },
): Promise<void> {
  await db
    .insert(organisations)
    .values({ id: createId<"OrganisationId">(), clerkOrgId: input.clerkOrgId, name: input.name })
    .onConflictDoUpdate({
      target: organisations.clerkOrgId,
      set: { name: input.name, updatedAt: new Date() },
    });
}

export async function syncMembership(
  db: Database,
  input: { clerkUserId: string; clerkOrgId: string; role: MembershipRole },
): Promise<void> {
  const [user] = await db.select().from(users).where(eq(users.clerkUserId, input.clerkUserId)).limit(1);
  const [organisation] = await db
    .select()
    .from(organisations)
    .where(eq(organisations.clerkOrgId, input.clerkOrgId))
    .limit(1);

  if (!user || !organisation) {
    throw new Error(
      "syncMembership requires the user and organisation to already be synced (missing local row).",
    );
  }

  await db
    .insert(memberships)
    .values({
      id: createId<"MembershipId">(),
      organisationId: organisation.id,
      userId: user.id,
      role: input.role,
    })
    .onConflictDoUpdate({
      target: [memberships.organisationId, memberships.userId],
      set: { role: input.role },
    });
}

export async function removeMembership(
  db: Database,
  input: { clerkUserId: string; clerkOrgId: string },
): Promise<void> {
  const [user] = await db.select().from(users).where(eq(users.clerkUserId, input.clerkUserId)).limit(1);
  const [organisation] = await db
    .select()
    .from(organisations)
    .where(eq(organisations.clerkOrgId, input.clerkOrgId))
    .limit(1);

  if (!user || !organisation) {
    return;
  }

  await db
    .delete(memberships)
    .where(and(eq(memberships.userId, user.id), eq(memberships.organisationId, organisation.id)));
}
