import { avg, count, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { benchmarkTasks, practiceRuns, promptPromotions, promptVersions } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import type { AgentRole } from "@arf-os/contracts";
import { scoreCandidateOutput } from "./scoring.js";
import { approvePromptVersion, deprecatePromptVersion, getApprovedPrompt, NoApprovedPromptError } from "./prompts.js";

export class BenchmarkTaskNotFoundError extends Error {
  constructor(benchmarkTaskId: string) {
    super(`No benchmark task exists with id ${benchmarkTaskId}.`);
    this.name = "BenchmarkTaskNotFoundError";
  }
}

export class PromptVersionNotFoundError extends Error {
  constructor(promptVersionId: string) {
    super(`No prompt version exists with id ${promptVersionId}.`);
    this.name = "PromptVersionNotFoundError";
  }
}

export interface SubmitPracticeRunInput {
  benchmarkTaskId: string;
  promptVersionId: string;
  candidateOutput: unknown;
  runByUserId: string;
}

/**
 * Spec section 10.2's flow condensed to what this milestone can honestly
 * run: no live model provider exists to generate `candidateOutput` itself
 * (fixture-provider.ts), so it's supplied by the caller -- a human running
 * a practice attempt, or a future phase's agent loop -- and scored here,
 * deterministically, against the task's hidden `expectedOutput`. Never
 * exposes `expectedOutput` back to the caller; only the score and which
 * fields matched/mismatched.
 */
export async function submitPracticeRun(db: Database, input: SubmitPracticeRunInput) {
  const [task] = await db.select().from(benchmarkTasks).where(eq(benchmarkTasks.id, input.benchmarkTaskId)).limit(1);
  if (!task) throw new BenchmarkTaskNotFoundError(input.benchmarkTaskId);

  const [prompt] = await db.select().from(promptVersions).where(eq(promptVersions.id, input.promptVersionId)).limit(1);
  if (!prompt) throw new PromptVersionNotFoundError(input.promptVersionId);

  const { score, matchedFields, mismatchedFields } = scoreCandidateOutput(input.candidateOutput, task.expectedOutput);

  const id = createId<"PracticeRunId">();
  await db.insert(practiceRuns).values({
    id,
    benchmarkTaskId: input.benchmarkTaskId,
    promptVersionId: input.promptVersionId,
    candidateOutput: input.candidateOutput,
    score: score.toFixed(4),
    matchedFields,
    mismatchedFields,
    runByUserId: input.runByUserId,
  });

  return { id, score, matchedFields, mismatchedFields };
}

export interface PromptScorecardEntry {
  promptVersionId: string;
  semanticVersion: string;
  status: string;
  averageScore: number | null;
  sampleSize: number;
}

/** Spec section 15.13's "role-specific scorecards" -- one row per prompt version this role has ever had, ordered newest first. */
export async function getScorecardForRole(db: Database, role: AgentRole): Promise<PromptScorecardEntry[]> {
  const prompts = await db.select().from(promptVersions).where(eq(promptVersions.role, role));

  const entries: PromptScorecardEntry[] = [];
  for (const prompt of prompts) {
    const [aggregate] = await db
      .select({ averageScore: avg(practiceRuns.score), sampleSize: count(practiceRuns.id) })
      .from(practiceRuns)
      .where(eq(practiceRuns.promptVersionId, prompt.id));
    entries.push({
      promptVersionId: prompt.id,
      semanticVersion: prompt.semanticVersion,
      status: prompt.status,
      averageScore: aggregate?.averageScore === null || aggregate?.averageScore === undefined ? null : Number(aggregate.averageScore),
      sampleSize: Number(aggregate?.sampleSize ?? 0),
    });
  }
  return entries.sort((a, b) => (a.promptVersionId < b.promptVersionId ? 1 : -1));
}

export class ChallengerNotEligibleError extends Error {
  constructor(promptVersionId: string, actualStatus: string) {
    super(`Prompt version ${promptVersionId} is ${actualStatus}, not CHALLENGER -- only a challenger may be promoted or rejected.`);
    this.name = "ChallengerNotEligibleError";
  }
}

export class NoPracticeRunsError extends Error {
  constructor(promptVersionId: string) {
    super(`Prompt version ${promptVersionId} has no practice runs yet -- a promotion decision needs at least one scored run.`);
    this.name = "NoPracticeRunsError";
  }
}

export interface DecidePromptPromotionInput {
  challengerPromptVersionId: string;
  decision: "PROMOTED" | "REJECTED";
  decidedByUserId: string;
}

/**
 * Spec section 10.5 steps 3-6: compare champion and challenger by role-
 * specific metrics (here, average practice-run score), then a human
 * approves or rejects -- this function IS that human decision, never
 * called automatically. On PROMOTED, the challenger becomes the new
 * APPROVED prompt and the previous champion (if any) is DEPRECATED, so
 * "production prompt version changes only after approval" (CLAUDE.md
 * section 11.2) stays true even though the write happens in the same
 * call as the decision record.
 */
export async function decidePromptPromotion(db: Database, input: DecidePromptPromotionInput) {
  const [challenger] = await db.select().from(promptVersions).where(eq(promptVersions.id, input.challengerPromptVersionId)).limit(1);
  if (!challenger) throw new PromptVersionNotFoundError(input.challengerPromptVersionId);
  if (challenger.status !== "CHALLENGER") throw new ChallengerNotEligibleError(challenger.id, challenger.status);

  const [challengerAggregate] = await db
    .select({ averageScore: avg(practiceRuns.score), sampleSize: count(practiceRuns.id) })
    .from(practiceRuns)
    .where(eq(practiceRuns.promptVersionId, challenger.id));
  const challengerSampleSize = Number(challengerAggregate?.sampleSize ?? 0);
  if (challengerSampleSize === 0) throw new NoPracticeRunsError(challenger.id);

  let championPromptVersionId: string | null = null;
  let championAverageScore: string | null = null;
  try {
    const champion = await getApprovedPrompt(db, challenger.role);
    championPromptVersionId = champion.id;
    const [championAggregate] = await db
      .select({ averageScore: avg(practiceRuns.score) })
      .from(practiceRuns)
      .where(eq(practiceRuns.promptVersionId, champion.id));
    championAverageScore = championAggregate?.averageScore ?? null;
  } catch (error) {
    if (!(error instanceof NoApprovedPromptError)) throw error;
  }

  const id = createId<"PromptPromotionId">();
  await db.insert(promptPromotions).values({
    id,
    role: challenger.role,
    challengerPromptVersionId: challenger.id,
    championPromptVersionId,
    challengerAverageScore: String(challengerAggregate!.averageScore),
    championAverageScore,
    sampleSize: challengerSampleSize,
    decision: input.decision,
    decidedByUserId: input.decidedByUserId,
  });

  if (input.decision === "PROMOTED") {
    await approvePromptVersion(db, challenger.id, input.decidedByUserId);
    if (championPromptVersionId) {
      await deprecatePromptVersion(db, championPromptVersionId);
    }
  }

  return { id };
}
