# @arf-os/contracts

Branded domain IDs and Zod-validated contracts for ARF-OS, per `CLAUDE.md` section 8. Every contract in `src/schemas/` exports a Zod schema, an inferred TypeScript type (`z.infer`), a `*_SCHEMA_VERSION` constant, and a satisfying `example*` object used directly by its test.

All IDs (`src/ids.ts`) are UUIDv7, branded per `CLAUDE.md` section 7.2 (`type StrategyVersionId = string & { readonly __brand: "StrategyVersionId" }`). `createId<Brand>()` generates one; `idSchema<Brand>()` validates and brands a UUID string.

## Provenance

Field shapes below come from a full read of `AI_RESEARCH_HEDGE_FUND_SPEC.md` at the repository root. Two categories:

- **Spec-concrete** — the spec gives the field list directly; the schema mirrors it.
- **Designed from prose** — the spec names the artefact as a required output but never gives its shape; the schema was designed from the surrounding responsibility/rule text and is a reasonable first cut, not a verbatim spec extraction. Expect these to change once the corresponding agent lane or worker is actually built.

| Contract | File | Provenance | Spec section(s) |
|---|---|---|---|
| Handoff | `schemas/handoff.ts` | Spec-concrete (full JSON example given) | §8 |
| Strategy Definition (SDL) | `schemas/strategy-definition.ts` | Spec-concrete (full JSON example given) | §9.1 |
| Parameter Manifest | `schemas/parameter-manifest.ts` | Wraps the SDL's spec-concrete `parameters[]` shape with identity/hash fields | §7.5, §9.1 |
| Domain Event | `schemas/domain-event.ts` | Spec-concrete envelope; `eventType` open string seeded from spec examples | §14.8 |
| Metric Snapshot | `schemas/metric-snapshot.ts` | Spec-concrete columns; `metricName`/`scopeType` enums seeded from the metric catalogue and CLAUDE.md's scope list | §12.5, §14.5, CLAUDE.md §14 |
| Backtest Run Result | `schemas/backtest-run-result.ts` | Spec-concrete DB columns + a `metrics` object using the milestone's "Independent metrics" list (mirrors the KPI shape the `trader-dev` MCP `quick_backtest` tool actually returns) | §14.5, CLAUDE_CODE_BUILD_PROMPT.md |
| Forward Signal | `schemas/forward-signal.ts` | Spec-concrete `arf.signal.v1` payload; only `ENTRY_LONG` is verbatim in the spec, other `eventType` values inferred by symmetry | §11.10, §13.7 |
| Committee Decision | `schemas/committee-decision.ts` | Combines the spec-concrete decision-form fields with the spec-concrete generic state-transition record; `outcome` uses the three-way enum CLAUDE_CODE_BUILD_PROMPT.md scopes for this milestone | §5.1, §15.14, CLAUDE_CODE_BUILD_PROMPT.md |
| State Transition | `schemas/state-transition.ts` | Spec-concrete generic transition record. Underlies `packages/workflow` in a later phase | §5.1 |
| Agent Task | `schemas/agent-task.ts` | Designed from prose (job design rules; orchestrator task inputs) | §6.2, §7.1, §14.9 |
| Agent Output | `schemas/agent-output.ts` | Designed from prose (typed output, assumptions/unknowns, confidence, sources, rejected alternatives, `BLOCKED` status) | §6.2 |
| Backtest Plan | `schemas/backtest-plan.ts` | Designed from prose (stage sequence + reproducibility field list) | §3.5, §12.1 |
| Validation Report | `schemas/validation-report.ts` | Designed from prose (test list, hard-fail/soft-concern rules); embeds the spec-concrete `PromotionRecommendation` and `EvidenceGrade` enums | §7.7, §16.1–16.3 |
| Paper Order | `schemas/paper-order.ts` | Designed from prose (forward-signal fields it originates from; order-lifecycle event types) | §7.8, §15.9 |
| Paper Fill | `schemas/paper-fill.ts` | Designed from prose (declared execution rules; fill-model lag health field) | §7.8 |
| Idempotency Record | `schemas/idempotency-record.ts` | Not in the spec at all — exists to satisfy `CLAUDE.md` §3.6 and the API's `Idempotency-Key` contract | CLAUDE.md §3.6, §17.5 |
| Idea Card | `schemas/idea-card.ts` | Designed from prose (an 18-field bullet list, not a JSON example) — the Idea Scout lane's required output, added in Phase 7 for the build prompt's named minimal agent-runtime path | §7.2 |

## Known deliberate deferral

`enums.ts`'s `WorkflowState` uses `CLAUDE.md`'s milestone-scoped 9-state list (`CAMPAIGN_BACKLOG` … `BLOCKED`), not the product spec's more granular 14+ state lifecycle diagram (§5). This was flagged as a spec/implementation conflict per `CLAUDE.md` §1 ("do not silently choose one") and resolved with the user in favor of the milestone scope. Revisit via ADR when `packages/workflow` is built.

## Backward compatibility

Each contract's `*_SCHEMA_VERSION` starts at `"1.0.0"`. Any field change to a contract already consumed by another package must bump that constant and note the change here.
