# @arf-os/db

PostgreSQL schema and migrations for ARF-OS, built with Drizzle ORM. Implements `CLAUDE.md` §27 item 2 ("Database and migrations").

## Scope

The product spec's full DB model (`AI_RESEARCH_HEDGE_FUND_SPEC.md` §14.4) lists 57 tables across every phase of the product (practice arena, forward testing, benchmark suites, ...). This package implements the narrower 23-table list `CLAUDE_CODE_BUILD_PROMPT.md` scopes for the current milestone — the same precedent Phase 1 (`packages/contracts`) established for `WorkflowState`. Forward-testing tables (`forward_deployments`, `paper_orders`, `paper_fills`, `signal_events`, `forward_equity_points`) arrived in Phase 15 alongside `worker-forward` (§27 item 15). Practice-arena tables (`benchmark_suites`, `benchmark_tasks`, `practice_runs`, `prompt_promotions`) arrived in Phase 16 (§27 item 16). `portfolio_snapshots` arrived in Phase 17 (§27 item 17). The spec's separate `forward_test_plans`, `health_snapshots`, `drift_reports`, and `benchmark_hidden_labels` tables are deliberately still excluded — see `apps/worker-forward`'s README and "Practice arena" below.

## Conventions

- **IDs**: every primary key is `uuid`, application-generated via `createId<Brand>()` from `@arf-os/contracts` (no `defaultRandom()`) — UUIDv7, per `CLAUDE.md` §7.2/§9.1.
- **Timestamps**: `timestamptz`, UTC, per `CLAUDE.md` §7.3. `updated_at` only exists on genuinely mutable rows; immutable/append-only tables (`strategy_versions`, `backtest_runs`, `trades`, `equity_points`, `drawdown_points`, `metric_snapshots`, `parity_reports`, `audit_events`, `outbox_events`, `idempotency_records`, `paper_orders`, `paper_fills`, `forward_equity_points`, `practice_runs`, `prompt_promotions`, `portfolio_snapshots`) have `created_at` only (`prompt_promotions` uses `decided_at` instead, since the decision timestamp *is* the creation timestamp — a promotion record is written once, at the moment a human decides). `signal_events` and `forward_deployments` are the exceptions with a genuinely mutable lifecycle status (same reasoning as `backtest_runs`/`tradingview_verifications`, which also aren't append-only-enforced) — `forward_deployments` gets `updated_at`, `signal_events` does not (its `received_at` is the creation timestamp; its `status` transition is expected to be its only later write, not a general "may be edited" column).
- **Money/ratios**: `numeric`, never floating point, per `CLAUDE.md` §7.4.
- **Enums**: sourced from `@arf-os/contracts`' Zod enums (`.options`) via `pgEnum(name, Schema.options)` — never redefined by hand, so the DB and the API/agent contracts can't silently drift apart on allowed values. See `src/schema/enums.ts`.
- **Organisation scoping**: `organisation_id` lives at the top of each ownership chain (`campaigns`, `strategies`) and cascades down via FK. Not duplicated onto every leaf table — enforcing it per-request (never trust a client-supplied org ID without a membership check) is an API-layer concern for a later phase.
- **Immutability**: no general DB-level UPDATE-blocking triggers — kept out of scope for most tables (app-level convention only). `audit_events` gets UPDATE+DELETE blocked (no outgoing FKs at all, so no cascade path can ever need it). `strategy_versions`, `workflow_transitions`, `agent_runs`, `handoffs`, `strategy_definitions`, `pine_revisions`, `validation_reports`, `parity_reports`, `paper_orders`, `paper_fills`, `forward_equity_points`, `practice_runs`, `prompt_promotions`, and `portfolio_snapshots` get UPDATE blocked only — each of these cascades from a parent table, and blocking DELETE too breaks the organisation-purge cascade (confirmed empirically, migrations 0003 and 0006) — see "Strategy registry" below. `signal_events` is deliberately **not** UPDATE-blocked: CLAUDE.md §16.1's webhook handler inserts it as `RECEIVED` and `apps/worker-forward` updates its `status` to `PROCESSED`/`REJECTED` after simulating the fill — the same real-lifecycle exception already established for `backtest_runs`/`tradingview_verifications`. `benchmark_suites` and `benchmark_tasks` are likewise not append-only — they're admin-curated registry data, the same category as `campaigns`/`strategies`, not research evidence.

## Table provenance

| Table | Provenance | Spec section(s) |
|---|---|---|
| `strategy_versions` | Spec-concrete columns | §14.5 |
| `backtest_runs` | Spec-concrete columns (metrics deliberately excluded — see `metric_snapshots`) | §14.5 |
| `metric_snapshots` | Spec-concrete columns; mirrors `MetricSnapshotSchema` | §14.5, §12.5 |
| `committee_decisions` | Mirrors `CommitteeDecisionSchema` (embeds the spec-concrete state-transition record) | §5.1, §15.14 |
| `idempotency_records` | Mirrors `IdempotencyRecordSchema` directly | CLAUDE.md §3.6, §17.5 |
| `strategy_lineage` | Designed from the version-branching lineage requirements | §5.2 |
| `trades` | Designed from the Trade table UI column list | §15.7 |
| `parity_reports` | Designed from the parity-check field set (paired local/reported values); `tolerance_version` and `tradingview_verification_id` added in Phase 14 alongside `@arf-os/tradingview`'s `computeParity` — moved from `schema/testing.ts` to `schema/verification.ts` in the same phase (no column rename, so the move needed only the two new columns' migration) | §13.4, §15 |
| `validation_reports` | Mirrors `ValidationReportSchema` (Phase 1) field-for-field; `backtest_runs.triggered_by_user_id` (Phase 13) makes CLAUDE.md §3.4's creator/validator separation a real, checkable fact | §7.7, §16, CLAUDE.md §3.4 |
| `artefacts` | Designed from the object-store path convention; Postgres holds identity/checksum, the object itself is authoritative in object storage (CLAUDE.md §9.1) | §14.7 |
| `audit_events` | Exact fields from CLAUDE.md §9.4; category list documented here, not enforced as a DB enum | CLAUDE.md §9.4, spec §17.4 |
| `outbox_events` | Not in the spec at all — exists to satisfy CLAUDE.md's transactional-outbox requirement; payload mirrors `DomainEventSchema` | CLAUDE.md §9.3 |
| `campaigns` | Designed from the orchestrator's campaign-brief inputs | §7.1 |
| `research_tasks` | Designed from the same job-design prose used for `AgentTaskSchema` in Phase 1 | §6.2, §7.1, §14.9 |
| `strategies` | Minimal — spec only says it "represents the conceptual lineage"; no "current version" pointer (see below) | §14.5 |
| `strategy_definitions` | Wraps `StrategyDefinitionSchema` (Phase 1) as JSONB | §9.1 |
| `pine_revisions` | Designed from Pine Engineer deliverables + metadata header fields; stores hash/pointer only, not source text | §7.5, §11.9 |
| `tradingview_verifications` | Designed from the verification workflow + Verification Upload screen fields | §13.2, §15.10 |
| `report_uploads` | Designed from the TradingView report ingestion rules | CLAUDE.md §15 |
| `organisations` / `users` / `memberships` | Spec gives no field-level shape (Clerk handles auth); minimal standard multi-tenant shape. Spec's full model has a separate `roles` table — the milestone scope folds that into a `role` enum column instead | §14.4 |
| `workflow_transitions` | Mirrors `StateTransitionSchema` (Phase 1) directly; added in Phase 6, not part of the original 23-table list | §5.1, CLAUDE.md §10 |
| `agent_runs` / `handoffs` | Mirror `AgentOutputSchema`/`HandoffSchema` (Phase 1) directly; added in Phase 7, not part of the original 23-table list | §6.2, §8, CLAUDE.md §27 item 7 |
| `prompt_versions` | Spec-concrete field list (role, semantic version, content hash, status, benchmark score, approved by, approved at); added in Phase 7 | §11.2 |
| `idea_cards` | Mirrors `IdeaCardSchema` (Phase 7, designed from prose); added in Phase 7 | §7.2 |
| `forward_deployments` | Designed from CLAUDE.md §16.2's deployment-manifest requirements (fill/latency/slippage/fee model versions, quantity model) plus spec §7.8's forward-test state list (`ForwardTestStateSchema`, Phase 1); added in Phase 15 | CLAUDE.md §16.2, §7.8 |
| `signal_events` | Designed from CLAUDE.md §16.1's webhook rules (store the raw safe payload, idempotency key) plus spec §13.7's idempotency-key formula; added in Phase 15 | CLAUDE.md §16.1, §13.7 |
| `paper_orders` / `paper_fills` | Mirror `PaperOrderSchema`/`PaperFillSchema` (Phase 1) field-for-field; added in Phase 15 | §7.8 |
| `forward_equity_points` | Same shape as `equity_points`, scoped to a forward deployment instead of a backtest run; added in Phase 15 | §7.8, §15.9 |
| `benchmark_suites` / `benchmark_tasks` | Designed from §14.4's table names plus §10.3's benchmark-type list; `benchmark_tasks.expected_output` folds in the spec's separate `benchmark_hidden_labels` table (see "Practice arena" below); added in Phase 16 | §10, §14.4 |
| `practice_runs` | Designed from §10.4's scoring-dimension list, scoped to what this milestone can score deterministically (see `@arf-os/agent-runtime`'s README); added in Phase 16 | §10.4, §14.4 |
| `prompt_promotions` | Designed from §10.5's champion/challenger approval flow; added in Phase 16 | §10.5, §14.4 |
| `portfolio_snapshots` | Designed from §7.11's Portfolio Researcher responsibilities, scoped to return correlation and symbol concentration only; added in Phase 17 | §7.11 |

## Audit log

`src/audit.ts` is the sanctioned way to write and read `audit_events`: `writeAuditEvent`, `getAuditTrailForAggregate`, `getAuditTrailForActor`. `AUDIT_CATEGORIES` re-exports the 10 category labels from spec §17.4 as a documentation/autocomplete aid — `action` itself stays an open text column, not a DB enum, matching this table's existing precedent.

This is the one table with real DB-level enforcement: migration `0001_audit_events_append_only.sql` adds Postgres `RULE`s that silently no-op any `UPDATE` or `DELETE` against `audit_events`, so `CLAUDE.md` §19's "tamper-evident audit trail" holds even against a bug or a direct `psql` session, not just application discipline.

## Strategy registry

`src/registry.ts` implements CLAUDE.md §27 item 5. `createStrategyVersion` is the one way to create a version — it computes `version_number` and, per CLAUDE.md §9.3's named transaction pair ("strategy-version creation plus lineage"), atomically inserts the matching `strategy_lineage` row whenever `parentVersionId` is set. `attachStrategyDefinition` turns a Postgres unique-constraint violation into a typed `DuplicateStrategyDefinitionError` rather than a raw error code.

Three small Phase 2 gaps surfaced and were fixed while building this:

- `strategy_versions.status` is now **nullable**. It uses spec §1.3's approval-level enum (`RESEARCH_APPROVED`, `PAPER_APPROVED`, `LIVE_CANDIDATE`, `LIVE_APPROVED`, `REJECTED`, `ARCHIVED`), none of which means "just created, not yet evaluated" — the spec's own wording ("a strategy *can receive* one of these statuses") implies a version may not have one yet, so `createStrategyVersion` leaves it `null` rather than forcing a synthetic value the spec never names.
- `strategy_definitions.strategy_version_id` now has a **unique index** — Phase 2 documented "one SDL per version" in prose but never enforced it.
- `strategy_lineage.parent_version_id` now has `ON DELETE CASCADE` (it didn't before). Without it, a full organisation-purge cascade delete gets blocked outright once a real lineage row exists — confirmed empirically, not assumed: `strategy_lineage.strategy_version_id` already cascaded, but the `parent_version_id` FK defaulted to `NO ACTION`, so Postgres refused to delete a parent version referenced that way.

**Append-only enforcement, extended and corrected.** Migration `0003` adds the same kind of Postgres `RULE` migration `0001` added for `audit_events`, this time for `strategy_versions` (CLAUDE.md §3.1 / §26: "never mutate a tested strategy version") — but **UPDATE only, not DELETE**. `strategies` has `ON DELETE CASCADE` onto `strategy_versions` (deleting a whole organisation is legitimate), and a `DO INSTEAD NOTHING` rule on `DELETE` broke that cascade at the Postgres referential-integrity level — confirmed empirically, it made the Phase 2 cascade-delete test fail outright rather than no-op cleanly. `audit_events` has no incoming cascade-delete path, so that risk didn't apply there.

## Workflow transitions

`workflow_transitions` mirrors `@arf-os/contracts`' `StateTransitionSchema` (spec §5.1) field-for-field and is written exclusively by `@arf-os/workflow`'s `transition()` function (Phase 6) — this package doesn't provide a helper for it directly, the way `audit.ts`/`registry.ts` do for their tables, since the whole point is that every write goes through the workflow engine's policy checks first, per `CLAUDE.md` §10 ("never scatter transition checks across route handlers").

## Agent runtime

`prompt_versions`, `agent_runs`, `handoffs`, and `idea_cards` are not part of the original 23-table milestone list this README's "Scope" section describes — `CLAUDE.md` §27 item 7 ("Agent-run storage and structured handoffs") calls for them regardless, so they were added when that phase needed them rather than treated as permanently out of scope. `agent_runs` and `handoffs` mirror the Phase 1 `AgentOutputSchema`/`HandoffSchema` contracts field-for-field and get the same UPDATE-only append-only treatment as `strategy_versions`/`workflow_transitions` (both cascade from parent tables). `prompt_versions` deliberately stays fully mutable — its whole design is status promotion (`DRAFT` → `CHALLENGER` → `APPROVED`/`DEPRECATED`, spec §11.2) via `UPDATE`, and it isn't organisation-scoped at all (prompts are a system-wide agent-runtime resource). See `@arf-os/agent-runtime`'s README for the actual read/write logic.

## Practice arena

`benchmark_suites`/`benchmark_tasks`/`practice_runs`/`prompt_promotions` arrived in Phase 16 (`CLAUDE.md` §27 item 16). `benchmark_tasks.expected_output` folds in the spec's separate `benchmark_hidden_labels` table (§14.4) — nothing in this build reads a task's expected output through a different access path than the task row itself, so a second table would only add a join with no behavioural difference. `practice_runs` and `prompt_promotions` get the same UPDATE-only append-only treatment as `agent_runs`/`handoffs` (both cascade from parent tables — `practice_runs` from `benchmark_tasks`, `prompt_promotions` from `prompt_versions`); `benchmark_suites`/`benchmark_tasks` stay fully mutable, since they're admin-curated registry data (same category as `campaigns`), not research evidence. None of these four tables are organisation-scoped, matching `prompt_versions`. See `@arf-os/agent-runtime`'s README for the deterministic scoring logic and the champion/challenger promotion flow.

## Portfolio research

`portfolio_snapshots` arrived in Phase 17 (`CLAUDE.md` §27 item 17, spec §7.11). Unlike every other new-table addition in this file, it's organisation-scoped directly (`organisation_id`, not derived by walking a strategy chain) — a snapshot spans an org-chosen set of strategy versions and must never let one organisation's snapshot reference another's strategies. `strategy_version_ids`/`correlation_matrix`/`symbol_concentration` are JSONB rather than normalised join tables: a snapshot is a single point-in-time computed artefact (same category as `metric_snapshots`), never queried by "find snapshots containing strategy X" in this build. Gets the same UPDATE-only append-only treatment as everywhere else in this table. See `@arf-os/metrics`'s README for the correlation/concentration calculations themselves.

## Pine source and manifest storage

Migration `0009` closes a gap left open since Phase 5: `strategy_definitions` and `pine_revisions` store exactly the two artefacts `CLAUDE.md` §3.1 names alongside "strategy version" itself ("Pine source", "Strategy definition") as things that must never be mutated, but neither table got the append-only `RULE` treatment `strategy_versions` did in migration `0003` — until now. Both get UPDATE blocked only, same reasoning as everywhere else in this table: both cascade from `strategy_versions`, so blocking `DELETE` too would break the organisation-purge cascade. See `@arf-os/pine`'s README for the actual read/write logic (`createPineRevision`) and the lint/hash/generation logic that produces what gets stored here.

## Known deliberate omission

`strategies` has no `current_version_id` pointer. Deriving the current/latest version is left to a query (`getLatestVersionNumber`, or the highest `version_number`) rather than a denormalised FK, both to avoid a `strategies` ↔ `strategy_versions` circular reference and because maintaining that pointer is workflow-transition logic that belongs to `packages/workflow` (a later phase), not the schema.

## Local development

```bash
cp .env.example .env   # point DATABASE_URL at your local Postgres
pnpm db:generate         # regenerate migrations/ after a schema change
pnpm db:migrate           # apply migrations
```
