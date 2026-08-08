# @arf-os/metrics

Independent trades/equity/metrics calculation, per `CLAUDE.md` §27 item 10 and §14 ("Metric calculation rules").

## Scope

- `types.ts` — `ClosedTrade`, this package's own canonical input shape. Deliberately decoupled from `@arf-os/tradingview`'s `ParsedTrade` (whose `entryTime`/`exitTime` are raw, un-normalised export strings — see that package's README). A `ClosedTrade` has already had its timestamps resolved to real `Date`s by whichever caller produced it; this package computes on trustworthy inputs, it doesn't parse untrusted ones.
- `equity.ts` — `reconstructEquity`, a trade-close-time equity series (one point per closed trade, marked at its exit time) from a trade ledger plus declared initial capital, per `CLAUDE_CODE_BUILD_PROMPT.md`'s "Equity reconstruction." See "Known limitations" for why this isn't a bar-by-bar mark-to-market curve.
- `drawdown.ts` — `computeDrawdown`, running-peak drawdown (value and percentage) from an equity series.
- `trade-metrics.ts` — one pure function per metric in `CLAUDE_CODE_BUILD_PROMPT.md`'s "Independent metrics" list (closed trade count, gross profit/loss, net profit, profit factor, win rate, avg win/loss, payoff ratio, max drawdown/%, longest losing streak, avg holding duration, monthly return series), matching `@arf-os/contracts`' `MetricNameSchema`'s 14 values exactly. `computeAllMetrics` aggregates all of them, keyed by `MetricName`, ready for one `metric_snapshots` row each.
- `store.ts` — `ingestBacktestRun`, the first code to actually write to `backtest_runs`/`trades`/`equity_points`/`drawdown_points`/`metric_snapshots` (all five tables already existed from Phase 2, unused until now). One transaction: insert the run, its trades, its reconstructed equity/drawdown series, and every non-null computed metric.

## Known limitations (deliberate, documented deferrals)

- **Equity is a trade-close-time series, not bar-by-bar mark-to-market.** A true intrabar equity curve needs open-position marking against OHLC bar data, which a closed-trade ledger alone doesn't provide — that would require a separate price feed, out of scope here. This is stated explicitly rather than silently approximated (`CLAUDE.md` §14: no silent dropping or guessing).
- **Undefined ratios return `null`, never a guess or `Infinity`.** `profitFactor`/`payoffRatio` return `null` when there are no losing trades (an undefined ratio) — distinct from `winRate`, which returns `0` for an empty trade list (a defined, not-undefined, answer).
- **`MONTHLY_RETURN`'s `metric_snapshots` row is only the most recent month.** `metric_snapshots` is one row per `(metric, scope)`, not an array column — a caller wanting the full month-by-month series should call `monthlyReturnSeries` directly rather than read it back from stored snapshots.
- **`ingestBacktestRun` always writes `status: "SUCCEEDED"`.** It ingests an already-finished trade ledger, not a running job — a job-lifecycle `backtest_runs` row (with `RUNNING`/`FAILED_*` states) belongs to whichever worker actually drives execution, a later phase.
