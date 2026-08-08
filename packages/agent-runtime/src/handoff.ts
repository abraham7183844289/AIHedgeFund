import type { Database } from "@arf-os/db";
import { handoffs } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import type { AgentRole } from "@arf-os/contracts";

/**
 * The persisted form of @arf-os/contracts' HandoffSchema (Phase 1, spec
 * section 8). Deliberately does not touch packages/workflow — the build
 * prompt's minimal-path scope explicitly says "do not let the model
 * transition workflow state," and CLAUDE.md section 26 repeats it as a
 * standing rule ("never let a worker bypass the workflow engine"). A
 * handoff is a record of "role A passed work to role B," not a state
 * change; deciding whether that handoff also warrants a
 * packages/workflow.transition() call is the orchestrator's job, made
 * separately and explicitly.
 */
export interface CreateHandoffInput {
  campaignId: string;
  strategyId?: string | null;
  strategyVersionId?: string | null;
  fromAgentRole: AgentRole;
  fromAgentRunId: string;
  promptVersionId: string;
  toRole: AgentRole;
  researchTaskId: string;
  status: "COMPLETE" | "BLOCKED" | "FAILED";
  summary: string;
  assumptions?: string[];
  unknowns?: string[];
  riskFlags?: string[];
  artefactIds?: string[];
  evidenceIds?: string[];
  requestedAction: string;
}

export async function createHandoff(db: Database, input: CreateHandoffInput): Promise<{ id: string }> {
  const id = createId<"HandoffId">();
  await db.insert(handoffs).values({
    id,
    campaignId: input.campaignId,
    strategyId: input.strategyId ?? null,
    strategyVersionId: input.strategyVersionId ?? null,
    fromAgentRole: input.fromAgentRole,
    fromAgentRunId: input.fromAgentRunId,
    promptVersionId: input.promptVersionId,
    toRole: input.toRole,
    researchTaskId: input.researchTaskId,
    status: input.status,
    summary: input.summary,
    assumptions: input.assumptions ?? [],
    unknowns: input.unknowns ?? [],
    riskFlags: input.riskFlags ?? [],
    artefactIds: input.artefactIds ?? [],
    evidenceIds: input.evidenceIds ?? [],
    requestedAction: input.requestedAction,
  });
  return { id };
}
