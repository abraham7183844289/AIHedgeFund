# @arf-os/backtest-sdk

The local `BacktestRunner`, per `CLAUDE.md` §27 item 12 and §13 (Backtest SDK rules).

## Scope: honest, not the full spec

The product spec's Backtest Lab screen (§15.7) describes a multi-dimensional run matrix (symbols × timeframes × segments × parameter sets × cost scenarios × runner types), a dozen chart types, parameter heatmaps, and benchmark comparisons. Building that now — with no multi-run campaigns, no real market data source, and no Pine execution engine in the repo — would mean an elaborate UI over data that isn't real, which is exactly what `CLAUDE.md`'s own closing instruction warns against: *"Do not spend the initial milestone creating... a beautiful but ungrounded dashboard."*

This phase instead implements `CLAUDE.md` §13's `BacktestRunner` interface exactly, plus one honest reference implementation:

- `types.ts` — `RunnerCapabilities`, `CompileInput`/`CompileResult`, `BacktestInput`/`BacktestResult`, and the `BacktestRunner` interface itself, with every field §13 requires (runner name/version, code/manifest/dataset/environment hash, parameters, execution settings, trades, warnings, timing, error details). `trades` alone is "enough data to reconstruct" equity — via `@arf-os/metrics`' `reconstructEquity` — so `BacktestResult` doesn't duplicate an equity array.
- `dataset.ts` — `generateFixtureDataset`/`standardFixtureDataset`: a deterministic, seeded synthetic OHLC series. An explicit development fixture (`CLAUDE_CODE_BUILD_PROMPT.md`: *"Do not use fake data outside tests and explicit development fixtures"*), never presented as real market data — no real market data source exists in this repo yet.
- `runners/reference-runner.ts` — `ReferenceRunner`: **not a Pine interpreter** (building one is its own large undertaking) and makes **no TradingView-parity claim** (that's §27 item 14, a separate phase). It evaluates one fixed, narrow, long-only fast/slow SMA crossover against whatever bars it's given, with real commission/slippage application, producing genuinely computed trades — not fabricated ones. `compile()` only hashes source identity; it does not parse or validate Pine.
- `store.ts` — `persistBacktestResult` bridges a `BacktestResult` into `@arf-os/metrics`' `ingestBacktestRun`, adding no calculation logic of its own. A `FAILED` result is recorded as `FAILED_TERMINAL` with no equity/drawdown/metrics computed — never coerced into a fabricated `SUCCEEDED` result.

## Known limitations (deliberate, documented deferrals)

- **Long-only, fixed 1-unit position size.** Position sizing and short entries are out of scope for this reference implementation.
- **Slippage is basis points of price** (`slippageTicks / 10,000`), not a real tick-size-based model — no tick size is defined for the synthetic fixture dataset.
- **No run matrix, charts, heatmaps, or benchmark comparison.** See "Scope" above — `apps/web`'s Backtest Lab screen (this phase) shows a single run's trade table and equity/drawdown curve only, not the full spec screen.
- **Not TradingView-parity-checked.** `CLAUDE.md` §27 item 14 is a separate, later phase.
