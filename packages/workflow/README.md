# @arf-os/workflow

The strategy-version state machine, per `CLAUDE.md` §27 item 6 ("Campaign and task workflow") and §10 ("Workflow engine rules"). Implements the exact function CLAUDE.md's own example gives:

```ts
const result = await transition(db, {
  strategyVersionId,
  from: "TRADINGVIEW_VERIFICATION",
  to: "PAPER_APPROVAL_REVIEW",
  actor,
  evidenceIds,
});
```

## Scope note: strategy-version scoped, not campaign-scoped

`CLAUDE.md`'s only concrete example ties `transition()` to a `strategyVersionId`, not a `campaignId`. `campaigns.status` (`packages/db`) stays a separate, simpler plain-text field — Phase 2 already documented that `WorkflowState` governs strategy-version lifecycle, not campaign lifecycle. `CAMPAIGN_BACKLOG` and `IDEA_RESEARCH` are read here as a strategy version's own earliest, pre-code states (an idea can be captured as a minimal `strategy_versions` row — Phase 5's `createStrategyVersion` doesn't require a finished Pine strategy to exist first) rather than as campaign-level states, since the spec never gives a transition-by-transition policy table to resolve this from directly.

## What's real vs. designed

`TRANSITION_POLICY` (`src/policy.ts`) is not spec-literal — the spec never gives a transition-by-transition table of required roles/evidence. It's designed from CLAUDE.md's role-separation principle (§17.2 in the spec: creators cannot be their own validator; the Judge grants or denies a gate, never the role that produced the evidence being judged) and the funnel the `WorkflowState` enum itself implies.

One hard-fail check is genuinely wired to real data, not a placeholder: `PAPER_APPROVAL_REVIEW → PAPER_APPROVED` queries `parity_reports` (`packages/db`, Phase 2) for the most recent row and fails the transition with `PARITY_REPORT_MISSING` or `PARITY_FAILED` accordingly — directly implementing `CLAUDE_CODE_BUILD_PROMPT.md`'s "Do not permit `PAPER_APPROVED` when required verification evidence is missing or parity is `FAIL`." No other hard-fail checks are wired yet because nothing upstream (CSV parser, backtest execution, agent-runtime) exists yet to produce the evidence they'd check — those are later build-order phases.

## Idempotency and failure

`transition()` never throws for an expected policy rejection (CLAUDE.md §10) — it returns `{ ok: false, reasonCodes: [...] }`. Reason codes: `TRANSITION_NOT_ALLOWED`, `ROLE_NOT_AUTHORISED`, `HUMAN_APPROVAL_REQUIRED`, `INSUFFICIENT_EVIDENCE`, `PARITY_REPORT_MISSING`, `PARITY_FAILED`.

Calling `transition()` again with the same `(strategyVersionId, from, to)` after it already succeeded returns the existing `workflow_transitions` row rather than writing a duplicate — the idempotency CLAUDE.md §10 requires. **Rejected attempts are not persisted by this package** — only accepted transitions get a `workflow_transitions` row. A caller that wants a record of a rejected attempt too should call `packages/db`'s `writeAuditEvent` (Phase 4) itself; conflating "the workflow's own ledger of what actually happened" with "every attempt anyone ever made" seemed like the wrong coupling to build into the engine itself.

## Policy version

`POLICY_VERSION_ID` (`src/policy.ts`) is a fixed literal UUID, the same simplification already accepted for `committee_decisions.policyVersion`/`workflow_transitions.policyVersion` in earlier phases — there's no `policy_versions` table in this milestone's scope. Bump it whenever `TRANSITION_POLICY`'s rules materially change, so historical transition rows stay attributable to the rules that actually governed them.
