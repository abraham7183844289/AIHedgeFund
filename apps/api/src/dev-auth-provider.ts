import type { AuthProvider, VerifiedIdentity } from "@arf-os/auth";
import { UnauthenticatedError } from "@arf-os/auth";

/**
 * Local-development-only AuthProvider, structurally identical to
 * @arf-os/auth's TestAuthProvider (packages/auth/tests/fixtures) but
 * that file is test-only and not exported from the package's public
 * barrel -- an app depending on test fixtures would be a real coupling
 * mistake, so this is its own copy, explicitly gated by NODE_ENV.
 * Tokens are "clerkUserId" or "clerkUserId::clerkOrgId" strings. Never
 * wired in when NODE_ENV is "production" -- see server.ts.
 */
export class DevAuthProvider implements AuthProvider {
  async verifySessionToken(token: string): Promise<VerifiedIdentity> {
    if (!token) {
      throw new UnauthenticatedError("Empty token.");
    }
    const [clerkUserId, clerkOrgId] = token.split("::");
    if (!clerkUserId) {
      throw new UnauthenticatedError("Malformed dev token.");
    }
    return { clerkUserId, clerkOrgId: clerkOrgId ?? null };
  }
}
