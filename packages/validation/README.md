# @arf-os/validation

Validation policy and reports, per `CLAUDE.md` §27 item 13.

## Scope: honest, not the full spec

The product spec's Validation Lab (§15.8) describes a twelve-panel analysis screen backed by robustness tests this repo does not implement yet: Monte Carlo simulation, parameter-neighbourhood survival, in-sample/out-of-sample segment splits, cross-market and regime-conditioned reruns, and forward-test evidence. Building a validation *score* that pretends to cover those categories — without the underlying computation — would be exactly the "beautiful but ungrounded" failure mode `CLAUDE.md`'s closing instruction warns against, and the opposite of its stated goal: *"make it easier to reject a weak strategy than to make it look strong."*

This phase instead implements:

- `policy.ts` — `EvidenceThresholds`, a plain versioned data structure (`DEFAULT_DISCOVERY_POLICY`), never inferred by a model. `CLAUDE.md` §3.7: promotion gates live in deterministic application code, not prompts.
- `evaluate.ts` — `evaluateStrategyVersion`, which reads the most recent `SUCCEEDED` `backtest_runs` row for a strategy version plus its real `metric_snapshots`, `trades`, and latest `parity_reports` row, and scores it against the spec §12.7 composite-evidence rubric. **Only categories backed by real, already-computed evidence contribute points**: data integrity, reproducibility/parity, cost and execution resilience, and concentration/tail risk (35 points total, achievable only with a passing parity report). The remaining categories — causality/non-repainting, out-of-sample performance, segment stability, parameter stability, cross-market/regime evidence, and forward evidence (65 points) — have no real data source in this build and score `0`, each with a `deferredReason` on its `ScoreCategory` entry and a corresponding `unresolvedQuestions` entry. This caps the realistically achievable score at 35/100, `RESEARCH_APPROVE` is intentionally unreachable at this phase, and the honest ceiling is documented rather than hidden.
- `store.ts` — `createValidationReport`, which enforces `CLAUDE.md` §3.4 ("creator cannot be sole validator") as a real, transactional check: it compares the calling `validatorUserId` against the evaluated backtest run's `backtest_runs.triggered_by_user_id` (added to the schema this phase) inside the same transaction as the insert, returning a typed `{ ok: false, reasonCodes: ["VALIDATOR_CANNOT_BE_CREATOR"] }` result rather than throwing — mirroring `@arf-os/workflow`'s `transition()` convention for expected policy rejections (`CLAUDE.md` §10). `getValidationReport`/`listValidationReportsForStrategyVersion` are read helpers.

The `validation_reports` table (`packages/db/src/schema/testing.ts`) is append-only at the database level via a Postgres `RULE` (migration `0011_validation_reports_append_only.sql`), the same pattern already proven for `audit_events` and `strategy_versions`.

## Known limitations (deliberate, documented deferrals)

- **No Pine-lint-to-backtest-run link.** The causality/non-repainting category needs a `@arf-os/pine` lint result tied to the specific run; the reference runner does not execute or lint real Pine source, so this category always scores 0.
- **No in-sample/out-of-sample segment split, parameter sweep, or cross-market/regime rerun exist yet.** Those three categories (40 of the 65 deferred points) require infrastructure this phase does not build — see `CLAUDE.md` §27 items further down the sequence.
- **No forward-test deployments exist yet** (§27 item 15, a later phase), so forward evidence always scores 0.
- **`robustnessTestIds` stays an empty array.** The spec's robustness test types (Monte Carlo, neighbourhood survival, parameter heatmaps) need simulation infrastructure this phase does not build; the column exists on `validation_reports` for forward compatibility but nothing populates it yet.
- **One named policy.** `DEFAULT_DISCOVERY_POLICY` is the spec's own "default discovery profile" example; the policy shape supports multiple named policies coexisting, but only one is wired up.
