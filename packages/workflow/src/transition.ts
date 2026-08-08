import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { parityReports, workflowTransitions } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import type { AgentRole, WorkflowState } from "@arf-os/contracts";
import { POLICY_VERSION_ID, getTransitionRule, type HardFailCheckName } from "./policy.js";

export interface TransitionActor {
  type: "USER" | "AGENT" | "SYSTEM";
  id: string;
  role: AgentRole | "HUMAN" | null;
}

export interface TransitionInput {
  strategyVersionId: string;
  from: WorkflowState;
  to: WorkflowState;
  actor: TransitionActor;
  evidenceIds?: string[];
  freeTextSummary?: string;
}

export type TransitionResult =
  | { ok: true; transitionId: string; toState: WorkflowState }
  | { ok: false; reasonCodes: string[] };

async function runHardFailCheck(
  db: Database,
  check: HardFailCheckName,
  strategyVersionId: string,
): Promise<string | undefined> {
  switch (check) {
    case "parity_not_failed": {
      const [latest] = await db
        .select()
        .from(parityReports)
        .where(eq(parityReports.strategyVersionId, strategyVersionId))
        .orderBy(desc(parityReports.createdAt))
        .limit(1);
      if (!latest) return "PARITY_REPORT_MISSING";
      if (latest.status === "FAIL") return "PARITY_FAILED";
      return undefined;
    }
    default:
      return undefined;
  }
}

/**
 * The single sanctioned way to move a strategy version through the
 * pipeline. CLAUDE.md section 10: allowed transitions, required evidence,
 * required role, human-approval requirement, hard-fail checks, policy
 * version, idempotent command, and decision-record generation are all
 * enforced here — never scattered across callers. Returns a typed result;
 * never throws for an expected policy rejection (only for genuine
 * infrastructure failures, e.g. the database being unreachable).
 *
 * Idempotent: calling this again with the exact same (strategyVersionId,
 * from, to) after it already succeeded returns the existing transition
 * record rather than writing a second one. Failed/rejected attempts are
 * not persisted here — packages/db's writeAuditEvent (Phase 4) is the
 * place for a caller that wants a record of a rejected attempt too.
 */
export async function transition(db: Database, input: TransitionInput): Promise<TransitionResult> {
  const rule = getTransitionRule(input.from, input.to);
  if (!rule) {
    return { ok: false, reasonCodes: ["TRANSITION_NOT_ALLOWED"] };
  }

  const reasonCodes: string[] = [];

  if (rule.requiredRole !== null && input.actor.role !== rule.requiredRole) {
    reasonCodes.push("ROLE_NOT_AUTHORISED");
  }
  if (rule.requiresHumanApproval && input.actor.type !== "USER") {
    reasonCodes.push("HUMAN_APPROVAL_REQUIRED");
  }
  const evidenceIds = input.evidenceIds ?? [];
  if (evidenceIds.length < rule.minEvidenceCount) {
    reasonCodes.push("INSUFFICIENT_EVIDENCE");
  }
  if (rule.hardFailCheck) {
    const failure = await runHardFailCheck(db, rule.hardFailCheck, input.strategyVersionId);
    if (failure) reasonCodes.push(failure);
  }

  if (reasonCodes.length > 0) {
    return { ok: false, reasonCodes };
  }

  const [existing] = await db
    .select()
    .from(workflowTransitions)
    .where(
      and(
        eq(workflowTransitions.strategyVersionId, input.strategyVersionId),
        eq(workflowTransitions.fromState, input.from),
        eq(workflowTransitions.toState, input.to),
        eq(workflowTransitions.policyVersion, POLICY_VERSION_ID),
      ),
    )
    .limit(1);
  if (existing) {
    return { ok: true, transitionId: existing.id, toState: input.to };
  }

  const id = createId<"WorkflowTransitionId">();
  await db.insert(workflowTransitions).values({
    id,
    strategyVersionId: input.strategyVersionId,
    fromState: input.from,
    toState: input.to,
    decision: "ADVANCE",
    reasonCodes: [],
    freeTextSummary: input.freeTextSummary ?? `${input.from} -> ${input.to}`,
    evidenceIds,
    policyVersion: POLICY_VERSION_ID,
    actorType: input.actor.type,
    actorId: input.actor.id,
    humanOverride: false,
  });

  return { ok: true, transitionId: id, toState: input.to };
}
