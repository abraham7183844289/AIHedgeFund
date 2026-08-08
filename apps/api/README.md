# @arf-os/api

Fastify HTTP API, per `CLAUDE.md` §27 items 11-12 and §17 (API rules). First app in the monorepo — `apps/` didn't exist before Phase 11.

## Scope

- `GET /v1/campaigns` — cursor-paginated, organisation-scoped.
- `GET /v1/campaigns/:id`
- `GET /v1/strategies?campaignId=` — cursor-paginated, organisation-scoped.
- `GET /v1/strategies/:id` — includes the latest `strategy_versions` row plus its attached SDL, Pine revision, and lineage, each explicitly `null` (not omitted) when absent, so the frontend can tell "not attached yet" apart from "still loading."
- `POST /v1/strategies/:id/backtest-runs` — this API's first write endpoint. Runs `@arf-os/backtest-sdk`'s `ReferenceRunner` synchronously against the standard fixture dataset for the strategy's latest version, and persists the result via `persistBacktestResult`. Requires an `Idempotency-Key` header (`CLAUDE.md` §17.5) — a repeated key with the same body replays the original response; a repeated key with a different body is rejected with `409`.
- `GET /v1/strategies/:id/backtest-runs` — list runs for a strategy's latest version.
- `GET /v1/backtest-runs/:id` — full detail: the run plus its trades, equity points, drawdown points, and metric snapshots. Organisation ownership is checked by walking `strategy_version → strategy → organisation_id`, since `backtest_runs` has no direct organisation column.

Route handlers are deliberately thin (`CLAUDE.md` §17.1): authenticate → authorise → validate → call `@arf-os/db` → map → return. No SQL or business logic beyond the query itself lives in `src/routes/*.ts`.

`src/routes/practice.ts` (Phase 16, `CLAUDE.md` §27 item 16) adds the Practice Arena: `GET /v1/practice/roles/:role/benchmark-suites` (never returns a hidden task's `expectedOutput`), prompt-version create/challenger-mark/list, `POST /v1/practice/benchmark-tasks/:id/runs` (scores a candidate output deterministically via `@arf-os/agent-runtime`'s `submitPracticeRun`, `Idempotency-Key` required), the role scorecard, and `POST /v1/practice/prompt-promotions` (the only place a challenger can become the new `APPROVED` prompt — always a human decision, `Idempotency-Key` required). These resources are not organisation-scoped, same as `prompt_versions` itself.

## Auth

`src/auth.ts`'s `createAuthPreHandler` requires `Authorization: Bearer <token>` (verified via `@arf-os/auth`'s `AuthProvider`) and `X-Organisation-Id` (checked against a real membership row via `requireOrganisationMembership` — CLAUDE.md §19: never trust a client-supplied organisation ID without a membership check).

`src/dev-auth-provider.ts`'s `DevAuthProvider` is local-development-only — structurally identical to `@arf-os/auth`'s test-only `TestAuthProvider`, duplicated here because that file isn't exported from the package's public barrel. `main.ts` only selects it when `NODE_ENV !== "production"` **and** `CLERK_SECRET_KEY` is unset; production always requires a real Clerk secret key, with no fallback path.

## Errors

`src/problem-details.ts` implements `CLAUDE.md` §7.5's problem-details shape (`type`/`title`/`status`/`detail`/`instance`/`code`/`traceId`, optional `validationErrors`). Unknown errors map to a bare 500 with no internal detail in the response body — the real error still reaches the server log via `request.log.error`.

## Known limitations

- Still no campaign/strategy/SDL/Pine-upload write endpoints, or decisions — only backtest-run triggering has been built so far.
- No rate limiting yet (`CLAUDE.md` §19: "Rate limit public endpoints") — these endpoints are all authenticated, not public, but this should still be added before any endpoint here is exposed without auth.
- `DevAuthProvider` accepts any non-empty token as a valid identity — strictly for local development and tests, gated out of any production path in `main.ts`.
