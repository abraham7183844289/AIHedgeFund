# @arf-os/web

Next.js App Router frontend, per `CLAUDE.md` §27 item 11 and §18 (frontend rules). Second app in the monorepo (`apps/api` is the first).

## Scope

- Strategy Library (`/strategies`) — lists strategies, filterable by campaign.
- Strategy Detail (`/strategies/[id]`) — tabbed view: Evidence summary, SDL, Pine source and manifest, and Lineage all render real data from `apps/api`; TradingView verification, Trades, Equity and drawdown, Metrics, Decisions, and Audit show an explicit "not available yet" empty state — this phase has no data source wired for them, and CLAUDE.md §25/18 requires real loading/empty/error states, never a fabricated chart or number standing in for missing data.
- Practice Arena (`/practice`, `/practice/[role]`, Phase 16) — a role picker plus a per-role screen: benchmark suites/tasks (hidden tasks never render `expectedOutput`, spec §15.13), prompt-version create/challenger-mark, a form to submit a practice run (a human pastes a candidate output as JSON, since no live model provider exists — see `@arf-os/agent-runtime`'s README), the resulting scorecard, and promote/reject actions on a `CHALLENGER` prompt.
- Portfolio Research (`/portfolio`, `/portfolio/[id]`, Phase 17) — a candidate picker (PAPER_APPROVED strategies, checkbox-select 2+), a "build snapshot" action, and a snapshot detail view rendering the return-correlation matrix and symbol-concentration table `apps/api`'s portfolio routes compute (`@arf-os/metrics`' `computeEquityCorrelation`/`computeConcentration`).

## Local setup

```bash
cp .env.example .env.local
pnpm db:seed          # from the repo root, with DATABASE_URL set -- inserts fixture data and prints the values .env.local needs
pnpm dev
```

`src/lib/api-client.ts` is the single typed client every fetch goes through (CLAUDE.md §18.5). Every Strategy Library/Detail page is a Server Component that fetches directly (CLAUDE.md §18.5: "Server components for stable read views"); the only Client Components are the two that need interactivity a Server Component can't provide — `CampaignFilter` (an `onChange` handler) and `Tabs` (local `useState` for the active tab).

## Known limitations

- **No real Clerk session wiring yet.** `api-client.ts` reads a fixed dev-mode identity from `ARF_DEV_USER_TOKEN`/`ARF_DEV_ORGANISATION_ID`, matching `apps/api`'s `DevAuthProvider` token scheme exactly. Wiring `@clerk/nextjs` for real sign-in is a separate, later piece of work — not silently faked past this phase, just not yet built.
- **Strategy Library's filters are campaign-only.** CLAUDE.md §18.2 also names state/market/timeframe/evidence-parity/date filters; `apps/api`'s `GET /v1/strategies` doesn't support them yet, and building UI controls for filters the API can't apply would be exactly the fake-looking-functional UI `CLAUDE_CODE_BUILD_PROMPT.md` warns against.
- **No charts.** CLAUDE.md §18.4 names a dedicated time-series library for equity/drawdown — deferred along with the Trades/Equity/Metrics tabs themselves, since there's no real data behind them yet.
