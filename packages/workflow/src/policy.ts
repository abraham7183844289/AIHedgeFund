import type { AgentRole, WorkflowState } from "@arf-os/contracts";

/**
 * A fixed, literal UUIDv7-shaped identifier for this policy config version.
 * There is no `policy_versions` table in this milestone (CLAUDE.md section
 * 27 scopes it out; committee_decisions and workflow_transitions both
 * already store policyVersion as a plain uuid with no FK for the same
 * reason). Bump this — and add a new POLICY_VERSION_ID — whenever
 * TRANSITION_POLICY's rules materially change, so historical
 * workflow_transitions rows stay attributable to the rules that actually
 * governed them at the time.
 */
export const POLICY_VERSION_ID = "018f4b3a-6e3a-7c4e-9b1a-0000000000f1";

const IN_PROGRESS_STATES: WorkflowState[] = [
  "CAMPAIGN_BACKLOG",
  "IDEA_RESEARCH",
  "HYPOTHESIS_DRAFT",
  "PINE_DEVELOPMENT",
  "TRADINGVIEW_VERIFICATION",
  "PAPER_APPROVAL_REVIEW",
];

export type RequiredActor = AgentRole | "HUMAN" | null;

export type HardFailCheckName = "parity_not_failed";

export interface TransitionRule {
  requiredRole: RequiredActor;
  requiresHumanApproval: boolean;
  minEvidenceCount: number;
  hardFailCheck?: HardFailCheckName;
}

function key(from: WorkflowState, to: WorkflowState): string {
  return `${from}->${to}`;
}

/**
 * The state machine CLAUDE.md section 10 requires: allowed transitions,
 * required evidence, required role, human-approval requirement, and (for
 * one transition where real upstream data already exists to check —
 * parity_reports, from Phase 2) a hard-fail check. Designed from spec
 * section 7's role-separation rules and the funnel implied by the
 * WorkflowState enum itself; not spec-literal since the spec never gives
 * a transition-by-transition policy table.
 *
 * Role choices reflect CLAUDE.md's separation-of-duties principle
 * (creator cannot be sole validator; the Judge grants/denies the gate,
 * never the role that produced the evidence being judged).
 */
export const TRANSITION_POLICY = new Map<string, TransitionRule>([
  // The forward funnel.
  [
    key("CAMPAIGN_BACKLOG", "IDEA_RESEARCH"),
    { requiredRole: null, requiresHumanApproval: false, minEvidenceCount: 0 },
  ],
  [
    key("IDEA_RESEARCH", "HYPOTHESIS_DRAFT"),
    { requiredRole: "IDEA_SCOUT", requiresHumanApproval: false, minEvidenceCount: 1 },
  ],
  [
    key("HYPOTHESIS_DRAFT", "PINE_DEVELOPMENT"),
    { requiredRole: "STRATEGY_ARCHITECT", requiresHumanApproval: false, minEvidenceCount: 1 },
  ],
  [
    key("PINE_DEVELOPMENT", "TRADINGVIEW_VERIFICATION"),
    { requiredRole: "PINE_ENGINEER", requiresHumanApproval: false, minEvidenceCount: 1 },
  ],
  [
    key("TRADINGVIEW_VERIFICATION", "PAPER_APPROVAL_REVIEW"),
    { requiredRole: "ROBUSTNESS_VALIDATOR", requiresHumanApproval: false, minEvidenceCount: 1 },
  ],
  [
    key("PAPER_APPROVAL_REVIEW", "PAPER_APPROVED"),
    {
      requiredRole: "STRATEGY_JUDGE",
      requiresHumanApproval: true,
      minEvidenceCount: 1,
      hardFailCheck: "parity_not_failed",
    },
  ],
]);

// Any in-progress state can be rejected (by the Judge) or blocked (by
// anyone flagging it stuck on external input) — and a blocked version can
// resume back into any in-progress state once unblocked.
for (const from of IN_PROGRESS_STATES) {
  TRANSITION_POLICY.set(key(from, "REJECTED"), {
    requiredRole: "STRATEGY_JUDGE",
    requiresHumanApproval: false,
    minEvidenceCount: 1,
  });
  TRANSITION_POLICY.set(key(from, "BLOCKED"), {
    requiredRole: null,
    requiresHumanApproval: false,
    minEvidenceCount: 0,
  });
  TRANSITION_POLICY.set(key("BLOCKED", from), {
    requiredRole: null,
    requiresHumanApproval: false,
    minEvidenceCount: 0,
  });
}

// REJECTED and PAPER_APPROVED are terminal for this version — CLAUDE.md
// section 3.1's "never mutate a tested version" means trying again means a
// brand new strategy_versions row (packages/db's registry.ts), not a
// transition out of a terminal state on this one.

export function getTransitionRule(from: WorkflowState, to: WorkflowState): TransitionRule | undefined {
  return TRANSITION_POLICY.get(key(from, to));
}
