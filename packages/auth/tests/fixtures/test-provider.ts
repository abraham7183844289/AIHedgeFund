import type { AuthProvider, VerifiedIdentity } from "../../src/provider.js";
import { UnauthenticatedError } from "../../src/errors.js";

/**
 * Deterministic fake AuthProvider for tests — no live Clerk account needed.
 * Tokens are just "clerkUserId" or "clerkUserId::clerkOrgId" strings;
 * anything else fails verification the same way a bad Clerk token would.
 */
export class TestAuthProvider implements AuthProvider {
  async verifySessionToken(token: string): Promise<VerifiedIdentity> {
    if (!token) {
      throw new UnauthenticatedError("Empty token.");
    }
    const [clerkUserId, clerkOrgId] = token.split("::");
    if (!clerkUserId) {
      throw new UnauthenticatedError("Malformed test token.");
    }
    return { clerkUserId, clerkOrgId: clerkOrgId ?? null };
  }
}
