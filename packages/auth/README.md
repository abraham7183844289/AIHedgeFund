# @arf-os/auth

Clerk-backed authentication and organisation-membership boundary for ARF-OS. Implements `CLAUDE.md` §27 item 3 ("Auth and organisation boundaries").

## What this is (and isn't)

The spec says almost nothing concrete about auth beyond naming the tool ("Clerk for authentication and organisation membership," spec line 1846). The real requirements come from `CLAUDE.md` §19's security rules — most directly *"Verify organisation ownership on every aggregate access"* and *"Never trust a client-supplied organisation ID without membership checks."* This package exists to make that a function call (`requireOrganisationMembership`), not a rule someone has to remember to apply.

`apps/api` doesn't exist yet (a later phase) — this package produces the library it will wire in as Fastify middleware and webhook route handlers. It doesn't stand up an HTTP layer itself.

## Provider abstraction

`AuthProvider` (`src/provider.ts`) is a two-line interface — `verifySessionToken(token) -> { clerkUserId, clerkOrgId }` — mirroring the `ModelProvider` pattern `CLAUDE.md` §11.1 already establishes for agent-runtime. `ClerkAuthProvider` (`src/clerk-provider.ts`) is the real implementation, a thin pass-through to `@clerk/backend`'s `verifyToken`.

**No live Clerk account exists for this project yet.** `ClerkAuthProvider` is therefore not unit-tested in isolation — there's nothing meaningful to assert without real Clerk credentials, and the interface it implements is exactly what's under test via `tests/fixtures/test-provider.ts`, a deterministic fake. When a real Clerk account is created, only `CLERK_SECRET_KEY`/`CLERK_WEBHOOK_SECRET` need to be set — no code changes.

## What's genuinely tested without Clerk

- **`verifyClerkWebhookSignature`** (`tests/webhook.test.ts`) — Clerk's webhook signing is plain HMAC-SHA256 via the `svix` scheme. The test manually signs a payload with a random secret (independent of any Clerk account) and confirms valid signatures pass, tampered payloads fail, and wrong-secret signatures fail.
- **`requireOrganisationMembership`** (`tests/integration/guard.test.ts`) — against a real local Postgres (same instance Phase 2 verified against): a real member passes, an unknown identity throws `UnauthenticatedError`, a known user with no membership row throws `ForbiddenError`, and cross-tenant access (a member of org A requesting org B) is rejected even when org B has its own legitimate members.
- **`sync.ts`** (`tests/integration/sync.test.ts`) — idempotent upserts against real Postgres: syncing the same Clerk user/org twice updates fields rather than duplicating rows, per `CLAUDE.md` §3.6 (Clerk webhooks are not guaranteed exactly-once).

## Known simplification

`webhook.ts`'s `mapClerkRole` maps Clerk's org-role strings (`org:admin`, `org:member`, ...) to `MembershipRole` (`OWNER`/`ADMIN`/`MEMBER`) with a simple suffix check. This is a documented guess, not a spec-given mapping — Clerk's actual role slugs are configured per-application and won't be known for certain until a real Clerk organisation exists to inspect.

## Local development

```bash
cp .env.example .env   # DATABASE_URL (reuse Phase 2's), plus Clerk keys once you have them
pnpm test                # webhook signature test, no DB or Clerk needed
pnpm test:integration     # guard + sync tests, needs DATABASE_URL pointing at a real Postgres
```
