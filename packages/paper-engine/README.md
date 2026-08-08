# @arf-os/paper-engine

Pure, deterministic paper-trading simulation, per CLAUDE.md §27 item 15 and §16.2 ("Paper execution is deterministic and versioned"). No database, no I/O -- `apps/worker-forward` owns fetching real data and persisting results; this package only computes.

## Scope

- `manifest.ts` -- `validateSignalAgainstManifest`: spec §11.10's "the webhook must not trust symbol, version, or quantity blindly" rule, called synchronously by `apps/api`'s webhook route before a signal is even enqueued.
- `quantity.ts` -- `deriveQuantity`: turns a deployment's single `quantityValue` sizing parameter into an actual unit quantity, per `quantityModel` (`fixed`/`cash`/`percent_of_equity`).
- `order.ts` -- `buildPaperOrder`: turns an incoming signal into a `PaperOrderSchema`-shaped order (Phase 1) or a typed rejection. CLAUDE.md's Pine-default philosophy ("pyramiding = 0") applied to paper trading too: every entry opens exactly one position; every exit closes the *entire* position the caller reports open, never a partial scale. No netting/pyramiding logic exists this phase. Exit signals (`EXIT_LONG`/`EXIT_SHORT`/`FLATTEN`) need to know the currently open position -- this package has no DB access and doesn't track state, so the caller looks it up from prior `paper_orders` and passes it in as `openPosition`.
- `fill.ts` -- `simulateFill`: a versioned, deterministic execution model (fixed slippage in basis points, fixed simulated latency, a flat fee rate) that always moves the fill price *against* the trader -- CLAUDE.md's "realistic costs" principle, same as `@arf-os/backtest-sdk`'s cost model.

## Known limitations (deliberate, documented deferrals)

- **One named execution model** (`DEFAULT_EXECUTION_MODEL`). Spec §7.8 allows a deployment to declare its own fill/latency/slippage/fee model versions; only one concrete model is implemented, matching `@arf-os/validation`'s single named policy precedent.
- **No tick-size table.** `PaperFillResult.slippageTicks` is a raw price-unit distance, not a real exchange tick count -- same documented limitation `@arf-os/backtest-sdk`'s README already carries.
- **No partial fills, no order book.** Every order fills completely at one simulated price; there's no partial-fill or queue-position modelling.
