# @arf-os/event-bus

The transactional outbox, per CLAUDE.md §9.3 ("Use an outbox table when a domain event must be emitted reliably after a transaction") and §4's technology list. Implements CLAUDE.md §27 item 15's async dispatch requirement for `POST /v1/webhooks/tradingview/:deploymentToken` ("Do not execute paper logic synchronously in the webhook request").

## No Redis/BullMQ in this environment

CLAUDE.md §4 names Redis and BullMQ as the queue technology. This development environment (Windows, no Docker, no WSL distro installed) has neither available, and installing either unilaterally would be a disruptive system change beyond this phase's scope. The `outbox_events` table (`packages/db/src/schema/platform.ts`, scaffolded in Phase 2, never used until this phase) already exists specifically to satisfy the same requirement Redis/BullMQ would — CLAUDE.md §9.3's transactional outbox pattern — so this package builds the queue on top of it instead:

- `publishDomainEvent` — writes a `DomainEventSchema`-shaped (Phase 1) row inside the caller's own transaction, so the event and the state change it describes commit or roll back together. Never called standalone from a webhook handler without wrapping the `signal_events` insert in the same transaction — see `apps/api`'s webhook route.
- `processNextPendingEvent` — the consumer side. Claims at most one undispatched row of a given `eventType` via `SELECT ... FOR UPDATE SKIP LOCKED` (safe under concurrent pollers — this is the same technique BullMQ/Redis and most Postgres-backed queue libraries use internally), runs a caller-supplied handler against it inside that claim's transaction, and only marks the row dispatched if the handler succeeds. A throwing handler rolls the whole transaction back (the claim itself undoes), leaving the row pending for the next poll; `attempts` is incremented in a separate statement afterward, since it has to survive the rollback.

`apps/worker-forward` polls `processNextPendingEvent` on an interval (see that app's README) rather than blocking on a Redis `BRPOP`-style wait — a real functional difference from a message broker (added latency between publish and pickup, bounded by the poll interval, not sub-millisecond), but at-least-once delivery, ordering-per-partition-key-approximated-by-`created_at`, and safe concurrent consumption all still hold.

## Known limitations (deliberate, documented deferrals)

- **Polling, not push.** No `LISTEN`/`NOTIFY` wiring to wake a poller immediately on insert — a fixed-interval poll loop is simpler and sufficient for this phase's signal volume (see `apps/worker-forward`'s README for the interval and its tradeoffs).
- **No dead-letter handling.** `attempts` is tracked but nothing currently stops retrying a permanently-failing event or routes it anywhere for inspection — a real production queue needs a max-attempts cutoff and an alert path; this phase surfaces `attempts` on the row for a human to find via a direct query, not yet a UI.
- **Single-event claim per call.** `processNextPendingEvent` claims exactly one row; a real BullMQ-backed worker would typically process a batch with configurable concurrency. Given this phase's expected signal volume (paper trading on one or a few symbols), one-at-a-time is honest and sufficient rather than prematurely optimised.
