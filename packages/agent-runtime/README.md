# @arf-os/agent-runtime

The agent execution engine, per `CLAUDE.md` §27 item 7 ("Agent-run storage and structured handoffs") and §11 ("Agent runtime rules").

## Scope: the build prompt's named minimal path, not the full agent roster

`CLAUDE_CODE_BUILD_PROMPT.md`'s "Agent runtime in this milestone" section is explicit: implement the role/task/prompt storage and structured-run interfaces generically, but only fully wire **one** path — creating an Idea Card through the `IDEA_SCOUT` role, using a fixture provider, not a live model. That's what `tests/integration/idea-scout.test.ts` demonstrates end to end. No live LLM provider is implemented — `FixtureModelProvider` (`src/fixture-provider.ts`) is deliberately the only `ModelProvider` this package ships, matching the build prompt's own suggestion ("a provider adapter **or** a deterministic fixture provider in development"). A real provider (OpenAI/Anthropic/etc.) can be added later behind the same `ModelProvider` interface with zero changes to `output-validation.ts`, `agent-run.ts`, or `handoff.ts`.

## The section 11.3 flow, implemented exactly

`output-validation.ts`'s `runStructuredGeneration` follows CLAUDE.md §11.3 literally: send the role prompt and task contract → receive model output → parse JSON → validate with Zod → **if invalid, retry once with the exact validation errors appended to the prompt** → if still invalid, return `{ status: "FAILED" }` rather than throwing. Every raw response (both attempts, if a retry happened) is returned to the caller for protected diagnostics storage (step 7) — this function never decides where that goes; `agent-run.ts`'s `recordAgentRun` only ever persists the safe summary fields (step 8), taking a `rawProviderOutputObjectKey` *pointer* rather than the raw bytes, the same object-storage-pointer pattern `packages/db`'s `pine_revisions` already uses.

## Never transitions workflow state

Per the build prompt's explicit instruction and `CLAUDE.md` §26 ("never let a worker bypass the workflow engine"), neither `recordAgentRun` nor `createHandoff` calls `@arf-os/workflow`'s `transition()`. A handoff is a record of "role A passed work to role B," not a lifecycle change — deciding whether a handoff also warrants a workflow transition is a separate, explicit decision for whatever orchestrates these calls (a later phase).

## Tool permissions

`tool-permissions.ts`'s `TOOL_PERMISSIONS` gives concrete allowlists for all 11 `AgentRole` values. CLAUDE.md §11.4 only spells out 7 of them by name (Idea Scout, Indicator Researcher, Pine Engineer, Backtest Engineer, Validator, Forward Operator, Judge) — those are used verbatim; the remaining 4 (`CHIEF_RESEARCH_ORCHESTRATOR`, `STRATEGY_ARCHITECT`, `DATA_INTEGRITY_ANALYST`, `PORTFOLIO_RESEARCHER`) are designed from each lane's spec §7 responsibilities, not spec-literal.

## Idea Card storage

`idea-card.ts`'s `createIdeaCard` persists the `idea_cards` row. Its `IdeaCardContentSchema` is `@arf-os/contracts`' `IdeaCardSchema` with the envelope fields (`schemaVersion`, `ideaCardId`, `campaignId`, `createdByAgentRunId`, `createdAt`) omitted — those are assigned by this code after generation, not requested from the model, since a fixture or live provider has no way to know its own future database identity. `runStructuredGeneration` validates against `IdeaCardContentSchema`, and `createIdeaCard` takes that validated content plus the envelope fields to insert.

## Prompt approval

`prompts.ts`'s `getApprovedPrompt` is structurally incapable of returning a `DRAFT` or `CHALLENGER` prompt — it queries `WHERE status = 'APPROVED'` only, implementing CLAUDE.md §11.2's "never load an unapproved challenger in production" as a type-level guarantee (the function has no parameter to request a different status) rather than a convention callers have to remember.

## Practice arena (Phase 16)

Implements spec §10's practice-and-self-improvement loop, scoped to what's honestly runnable with no live model provider (see "Scope" above): `scoring.ts` computes a **deterministic** score — the fraction of a benchmark task's expected-output keys a submitted candidate output matched exactly — because §10.4's other dimensions (cost, latency, policy compliance, human-review score) either require a live provider or an actual human reviewer, neither of which this milestone has. A "practice run" is therefore a human- or future-agent-supplied candidate output scored against a hidden expected output, the same "no unattended automation" posture CLAUDE.md §3.8 already applies to TradingView verification.

`practice.ts`:
- `submitPracticeRun` scores a candidate against `benchmark_tasks.expected_output` and persists the result. Never returns `expectedOutput` itself, only the score and which fields matched/mismatched.
- `getScorecardForRole` averages `practice_runs.score` per prompt version for a role — spec §15.13's "role-specific scorecards."
- `decidePromptPromotion` is the **only** place a champion/challenger comparison can turn into a real status change: it requires the target to already be `CHALLENGER` with at least one practice run, then records a `prompt_promotions` row. On `PROMOTED`, it calls `approvePromptVersion` on the challenger and `deprecatePromptVersion` on the previous champion (if one existed) — always a human-driven call (`decidedByUserId`), never automatic, per spec §10.5 step 5 ("a human approves or rejects the challenger").

`prompts.ts` gained `markPromptVersionAsChallenger` (spec §10.5 step 2: "the change is stored as a challenger version") and `deprecatePromptVersion` (called only by `decidePromptPromotion` above) alongside the existing `createPromptVersion`/`approvePromptVersion`/`getApprovedPrompt`.
