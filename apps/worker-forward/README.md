# apps/worker-forward

The TradingView webhook's async consumer, per CLAUDE.md §5/§27 item 15. The first `apps/worker-*` process in this repo.

## What it does

`apps/api`'s `POST /v1/webhooks/tradingview/:deploymentToken` route validates a signal and writes it to `signal_events` plus a `forward_signal.received` row in the transactional outbox (`@arf-os/event-bus`), then returns immediately -- CLAUDE.md §16.1: "Do not execute paper logic synchronously in the webhook request." This app is that "later": it polls the outbox, and for each `forward_signal.received` event:

1. Loads the `signal_events` row and its `forward_deployments` manifest.
2. Derives the deployment's currently open position (`position.ts`'s `getOpenPosition`, replayed from `paper_orders`/`paper_fills` history -- no separate position table) and current equity (`getCurrentEquity`, the latest `forward_equity_points` row, or the deployment's starting capital if none exists yet).
3. Calls `@arf-os/paper-engine`'s `buildPaperOrder` and, if accepted, `simulateFill`.
4. Persists `paper_orders` + `paper_fills` + a new `forward_equity_points` row (cash-basis: an entry costs its fee with no realised P&L yet; an exit realises `(fillPrice - entryFillPrice) * quantity * direction`, minus its own fee), and marks the `signal_events` row `PROCESSED` or `REJECTED`.
5. Updates the deployment's `last_heartbeat_at`.

All of this runs inside `@arf-os/event-bus`'s claim transaction (`processNextPendingEvent`), so a crash mid-processing rolls the whole thing back and the outbox event stays pending for the next poll -- at-least-once delivery, never partial writes.

## Known limitations (deliberate, documented deferrals)

- **No Redis/BullMQ.** `main.ts` polls the outbox on a fixed interval (`POLL_INTERVAL_MS`, default 2000ms) instead of blocking on a broker -- see `@arf-os/event-bus`'s README for why. This adds up to one poll interval of latency between a signal arriving and its fill being simulated; acceptable for this phase's expected signal volume, not acceptable at high frequency.
- **One process, no horizontal scaling.** A second `apps/worker-forward` instance would work correctly (the outbox's `FOR UPDATE SKIP LOCKED` claim is safe under concurrent pollers), but nothing here manages running more than one -- no supervisor, no backpressure, no autoscaling.
- **No dead-letter handling.** A signal whose processing keeps failing (e.g. a bug, a bad manifest) retries forever on the same poll interval; `outbox_events.attempts` tracks the count but nothing currently caps it or alerts a human. See `@arf-os/event-bus`'s README.
- **`forward_test_plans`, `health_snapshots`, `drift_reports`** (spec §14.4's forward-testing table list) don't exist. A deployment's manifest fields stand in for a separate "plan"; `forward_deployments.last_heartbeat_at`/`status` stand in for a time-series health history; drift detection (comparing forward distribution to backtest expectations, spec §7.8 responsibility #8) needs real statistical infrastructure this phase doesn't build.
