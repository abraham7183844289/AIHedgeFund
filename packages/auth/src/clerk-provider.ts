import { verifyToken } from "@clerk/backend";
import type { AuthProvider, VerifiedIdentity } from "./provider.js";
import { UnauthenticatedError } from "./errors.js";

/**
 * Real Clerk-backed AuthProvider. Deliberately thin — a direct pass-through
 * to @clerk/backend's verifyToken — and not unit-tested in isolation, since
 * there is nothing to meaningfully verify without live Clerk credentials.
 * The interface it implements (AuthProvider) is what's under test via the
 * fixture provider in tests/fixtures/test-provider.ts.
 */
export class ClerkAuthProvider implements AuthProvider {
  constructor(private readonly secretKey: string) {}

  async verifySessionToken(token: string): Promise<VerifiedIdentity> {
    try {
      const claims = await verifyToken(token, { secretKey: this.secretKey });
      return {
        clerkUserId: claims.sub,
        clerkOrgId: claims.org_id ?? null,
      };
    } catch (error) {
      throw new UnauthenticatedError(
        error instanceof Error ? error.message : "Session token verification failed.",
      );
    }
  }
}
