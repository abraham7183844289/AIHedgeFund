import { and, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { memberships, users } from "@arf-os/db";
import type { OrganisationId } from "@arf-os/contracts";
import type { AuthContext } from "./context.js";
import { ForbiddenError, UnauthenticatedError } from "./errors.js";

/**
 * The code form of CLAUDE.md section 19: "Verify organisation ownership on
 * every aggregate access" / "Never trust a client-supplied organisation ID
 * without membership checks." Resolves the caller's local user row from
 * their verified Clerk identity, then requires an actual membership row
 * for the requested organisation — never infers access from the org ID
 * alone.
 */
export async function requireOrganisationMembership(
  db: Database,
  clerkUserId: string,
  organisationId: OrganisationId,
): Promise<AuthContext> {
  const [user] = await db.select().from(users).where(eq(users.clerkUserId, clerkUserId)).limit(1);
  if (!user) {
    throw new UnauthenticatedError("No local user record for this Clerk identity.");
  }

  const [membership] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.userId, user.id), eq(memberships.organisationId, organisationId)))
    .limit(1);

  if (!membership) {
    throw new ForbiddenError();
  }

  return {
    userId: user.id as AuthContext["userId"],
    organisationId,
    role: membership.role,
  };
}
