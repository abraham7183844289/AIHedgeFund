import type { Database } from "@arf-os/db";
import { agentRuns } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import type { AgentRole } from "@arf-os/contracts";

/**
 * The persisted form of @arf-os/contracts' AgentOutputSchema (Phase 1).
 * CLAUDE.md section 11.3 step 8: "Store only safe summaries in normal UI
 * records" — `payload`/`summary`/etc are exactly that; the full raw
 * provider output (both attempts, on a retry) is the caller's
 * responsibility to write to object storage first and pass in only the
 * resulting `rawProviderOutputObjectKey` pointer, per step 7. This
 * function does not touch object storage itself — packages/agent-runtime
 * doesn't own that concern (matching how packages/db's pine_revisions,
 * Phase 2, only ever stores object-storage pointers, never bytes).
 */
export interface RecordAgentRunInput {
  researchTaskId: string;
  role: AgentRole;
  promptVersionId: string;
  status: "COMPLETE" | "BLOCKED" | "FAILED";
  payload?: unknown;
  summary: string;
  assumptions?: string[];
  unknowns?: string[];
  confidence?: number;
  sources?: unknown;
  rejectedAlternatives?: string[];
  blockedReason?: string;
  costUsd: number;
  tokensUsed: number;
  rawProviderOutputObjectKey?: string;
}

export async function recordAgentRun(db: Database, input: RecordAgentRunInput): Promise<{ id: string }> {
  const id = createId<"AgentRunId">();
  await db.insert(agentRuns).values({
    id,
    researchTaskId: input.researchTaskId,
    role: input.role,
    promptVersionId: input.promptVersionId,
    status: input.status,
    payload: input.payload ?? null,
    summary: input.summary,
    assumptions: input.assumptions ?? [],
    unknowns: input.unknowns ?? [],
    confidence: input.confidence !== undefined ? input.confidence.toFixed(3) : null,
    sources: input.sources ?? null,
    rejectedAlternatives: input.rejectedAlternatives ?? [],
    blockedReason: input.blockedReason ?? null,
    costUsd: input.costUsd.toFixed(4),
    tokensUsed: input.tokensUsed,
    rawProviderOutputObjectKey: input.rawProviderOutputObjectKey ?? null,
  });
  return { id };
}
