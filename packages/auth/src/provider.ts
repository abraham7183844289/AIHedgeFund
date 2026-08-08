/**
 * Small provider interface, mirroring the ModelProvider abstraction
 * CLAUDE.md section 11.1 already establishes for agent-runtime: the
 * business logic (guard.ts, sync.ts) depends only on this interface, never
 * on @clerk/backend directly, so a test double can stand in without any
 * live Clerk account.
 */
export interface VerifiedIdentity {
  clerkUserId: string;
  clerkOrgId: string | null;
}

export interface AuthProvider {
  verifySessionToken(token: string): Promise<VerifiedIdentity>;
}
