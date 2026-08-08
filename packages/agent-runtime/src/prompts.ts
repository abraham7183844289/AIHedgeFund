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

/** Spec section 10.5 step 2: "The change is stored as a challenger version." Only a DRAFT prompt may become a CHALLENGER -- never load an unapproved challenger straight from DRAFT. */
export async function markPromptVersionAsChallenger(db: Database, promptVersionId: string): Promise<void> {
  await db.update(promptVersions).set({ status: "CHALLENGER" }).where(eq(promptVersions.id, promptVersionId));
}

/** Used when a challenger is promoted (decidePromptPromotion in practice.ts) to retire the prompt it replaced -- CLAUDE.md section 16.2's "create a new one, don't edit the running one" ethos applied to prompts. */
export async function deprecatePromptVersion(db: Database, promptVersionId: string): Promise<void> {
  await db.update(promptVersions).set({ status: "DEPRECATED" }).where(eq(promptVersions.id, promptVersionId));
}

export async function listPromptVersionsForRole(db: Database, role: AgentRole) {
  return db.select().from(promptVersions).where(eq(promptVersions.role, role)).orderBy(desc(promptVersions.createdAt));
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
