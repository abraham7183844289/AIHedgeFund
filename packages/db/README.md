# @arf-os/db

PostgreSQL schema and migrations for ARF-OS, built with Drizzle ORM. Implements `CLAUDE.md` §27 item 2 ("Database and migrations").

## Scope

The product spec's full DB model (`AI_RESEARCH_HEDGE_FUND_SPEC.md` §14.4) lists 57 tables across every phase of the product (practice arena, forward testing, benchmark suites, ...). This package implements the narrower 23-table list `CLAUDE_CODE_BUILD_PROMPT.md` scopes for the current milestone — the same precedent Phase 1 (`packages/contracts`) established for `WorkflowState`. Forward-testing tables (`forward_deployments`, `paper_orders`, `paper_fills`, `signal_events`, `forward_equity_points`) are deliberately excluded even though their *contracts* already exist — those tables arrive with `worker-forward`, much later in the build order (§27 item 15).

## Conventions

- **IDs**: every primary key is `uuid`, application-generated via `createId<Brand>()` from `@arf-os/contracts` (no `defaultRandom()`) — UUIDv7, per `CLAUDE.md` §7.2/§9.1.
- **Timestamps**: `timestamptz`, UTC, per `CLAUDE.md` §7.3. `updated_at` only exists on genuinely mutable rows; immutable/append-only tables (`strategy_versions`, `backtest_runs`, `trades`, `equity_points`, `drawdown_points`, `metric_snapshots`, `parity_reports`, `audit_events`, `outbox_events`, `idempotency_records`) have `created_at` only.
- **Money/ratios**: `numeric`, never floating point, per `CLAUDE.md` §7.4.
- **Enums**: sourced from `@arf-os/contracts`' Zod enums (`.options`) via `pgEnum(name, Schema.options)` — never redefined by hand, so the DB and the API/agent contracts can't silently drift apart on allowed values. See `src/schema/enums.ts`.
- **Organisation scoping**: `organisation_id` lives at the top of each ownership chain (`campaigns`, `strategies`) and cascades down via FK. Not duplicated onto every leaf table — enforcing it per-request (never trust a client-supplied org ID without a membership check) is an API-layer concern for a later phase.
- **Immutability**: no general DB-level UPDATE-blocking triggers — kept out of scope for most tables (app-level convention only). `audit_events` is the one exception: see "Audit log" below.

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
| `parity_reports` | Designed from the parity-check field set (paired local/reported values) | §13.4, §15 |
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

## Audit log

`src/audit.ts` is the sanctioned way to write and read `audit_events`: `writeAuditEvent`, `getAuditTrailForAggregate`, `getAuditTrailForActor`. `AUDIT_CATEGORIES` re-exports the 10 category labels from spec §17.4 as a documentation/autocomplete aid — `action` itself stays an open text column, not a DB enum, matching this table's existing precedent.

This is the one table with real DB-level enforcement: migration `0001_audit_events_append_only.sql` adds Postgres `RULE`s that silently no-op any `UPDATE` or `DELETE` against `audit_events`, so `CLAUDE.md` §19's "tamper-evident audit trail" holds even against a bug or a direct `psql` session, not just application discipline.

## Known deliberate omission

`strategies` has no `current_version_id` pointer. Deriving the current/latest version is left to a query (highest `version_number`) rather than a denormalised FK, both to avoid a `strategies` ↔ `strategy_versions` circular reference and because maintaining that pointer is workflow-transition logic that belongs to `packages/workflow` (a later phase), not the schema.

## Local development

```bash
cp .env.example .env   # point DATABASE_URL at your local Postgres
pnpm db:generate         # regenerate migrations/ after a schema change
pnpm db:migrate           # apply migrations
```
