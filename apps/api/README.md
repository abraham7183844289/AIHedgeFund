# @arf-os/api

Fastify HTTP API, per `CLAUDE.md` §27 item 11 and §17 (API rules). First app in the monorepo — `apps/` didn't exist before this phase.

## Scope

Read-only endpoints powering the Strategy Library and Strategy Detail screens (`apps/web`):

- `GET /v1/campaigns` — cursor-paginated, organisation-scoped.
- `GET /v1/campaigns/:id`
- `GET /v1/strategies?campaignId=` — cursor-paginated, organisation-scoped.
- `GET /v1/strategies/:id` — includes the latest `strategy_versions` row plus its attached SDL, Pine revision, and lineage, each explicitly `null` (not omitted) when absent, so the frontend can tell "not attached yet" apart from "still loading."

Route handlers are deliberately thin (`CLAUDE.md` §17.1): authenticate → authorise → validate → call `@arf-os/db` → map → return. No SQL or business logic beyond the query itself lives in `src/routes/*.ts`.

## Auth

`src/auth.ts`'s `createAuthPreHandler` requires `Authorization: Bearer <token>` (verified via `@arf-os/auth`'s `AuthProvider`) and `X-Organisation-Id` (checked against a real membership row via `requireOrganisationMembership` — CLAUDE.md §19: never trust a client-supplied organisation ID without a membership check).

`src/dev-auth-provider.ts`'s `DevAuthProvider` is local-development-only — structurally identical to `@arf-os/auth`'s test-only `TestAuthProvider`, duplicated here because that file isn't exported from the package's public barrel. `main.ts` only selects it when `NODE_ENV !== "production"` **and** `CLERK_SECRET_KEY` is unset; production always requires a real Clerk secret key, with no fallback path.

## Errors

`src/problem-details.ts` implements `CLAUDE.md` §7.5's problem-details shape (`type`/`title`/`status`/`detail`/`instance`/`code`/`traceId`, optional `validationErrors`). Unknown errors map to a bare 500 with no internal detail in the response body — the real error still reaches the server log via `request.log.error`.

## Known limitations

- Read-only. No write endpoints (campaign/strategy creation, SDL/Pine upload, decisions) yet — those need idempotency-key handling (`CLAUDE.md` §17.5) and are a larger, separate lift than this phase's "Strategy Library and Strategy Detail" scope calls for.
- No rate limiting yet (`CLAUDE.md` §19: "Rate limit public endpoints") — these endpoints are all authenticated, not public, but this should still be added before any endpoint here is exposed without auth.
- `DevAuthProvider` accepts any non-empty token as a valid identity — strictly for local development and tests, gated out of any production path in `main.ts`.
