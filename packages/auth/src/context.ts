import type { OrganisationId, UserId } from "@arf-os/contracts";
import type { membershipRoleEnum } from "@arf-os/db";

export type MembershipRole = (typeof membershipRoleEnum.enumValues)[number];

/**
 * The resolved, checked identity a future apps/api attaches to every
 * authenticated, organisation-scoped request. Never constructed directly
 * from client input — only requireOrganisationMembership (guard.ts)
 * produces one, after verifying the membership row actually exists.
 */
export interface AuthContext {
  userId: UserId;
  organisationId: OrganisationId;
  role: MembershipRole;
}
