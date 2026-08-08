import { and, desc, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { Database } from "@arf-os/db";
import { promptVersions } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import type { AgentRole } from "@arf-os/contracts";

/** Thrown by getApprovedPrompt when no APPROVED prompt exists for a role. */
export class NoApprovedPromptError extends Error {
  constructor(role: AgentRole) {
    super(`No APPROVED prompt version exists for role ${role}.`);
    this.name = "NoApprovedPromptError";
  }
}

export interface CreatePromptVersionInput {
  role: AgentRole;
  semanticVersion: string;
  promptText: string;
}

export async function createPromptVersion(
  db: Database,
  input: CreatePromptVersionInput,
): Promise<{ id: string }> {
  const id = createId<"PromptVersionId">();
  const contentHash = `sha256:${createHash("sha256").update(input.promptText).digest("hex")}`;
  await db.insert(promptVersions).values({
    id,
    role: input.role,
    semanticVersion: input.semanticVersion,
    contentHash,
    promptText: input.promptText,
    status: "DRAFT",
  });
  return { id };
}

export async function approvePromptVersion(
  db: Database,
  promptVersionId: string,
  approvedByUserId: string,
): Promise<void> {
  await db
    .update(promptVersions)
    .set({ status: "APPROVED", approvedByUserId, approvedAt: new Date() })
    .where(eq(promptVersions.id, promptVersionId));
}

/**
 * CLAUDE.md section 11.2: "Never load an unapproved challenger in
 * production." This is the only sanctioned way to resolve which prompt an
 * agent run actually uses — it is structurally incapable of returning a
 * DRAFT or CHALLENGER prompt. Picks the most recently approved version for
 * the role.
 */
export async function getApprovedPrompt(db: Database, role: AgentRole) {
  const [prompt] = await db
    .select()
    .from(promptVersions)
    .where(and(eq(promptVersions.role, role), eq(promptVersions.status, "APPROVED")))
    .orderBy(desc(promptVersions.approvedAt))
    .limit(1);
  if (!prompt) {
    throw new NoApprovedPromptError(role);
  }
  return prompt;
}
