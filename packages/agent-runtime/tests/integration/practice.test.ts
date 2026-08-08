import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, schema, type Database } from "@arf-os/db";
import { createPromptVersion, markPromptVersionAsChallenger, approvePromptVersion } from "../../src/prompts.js";
import {
  submitPracticeRun,
  getScorecardForRole,
  decidePromptPromotion,
  ChallengerNotEligibleError,
  NoPracticeRunsError,
} from "../../src/practice.js";

const DATABASE_URL = process.env.DATABASE_URL;

/**
 * Uses STRATEGY_ARCHITECT, not IDEA_SCOUT -- every other integration test
 * file in this package shares IDEA_SCOUT prompt_versions rows (prompt_versions
 * is unscoped, per prompts.test.ts's own comment on that), and
 * decidePromptPromotion's champion lookup would be genuinely ambiguous
 * under that concurrency. A role no other test file touches gives this
 * file sole ownership of "the champion" for the duration of each test.
 */
describe.skipIf(!DATABASE_URL)("practice arena (requires a live DATABASE_URL)", () => {
  let db: Database;
  const suiteIdsToClean: string[] = [];
  const promptVersionIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (suiteIdsToClean.length > 0) {
      const id = suiteIdsToClean.pop()!;
      await db.delete(schema.benchmarkSuites).where(eq(schema.benchmarkSuites.id, id));
    }
    while (promptVersionIdsToClean.length > 0) {
      const id = promptVersionIdsToClean.pop()!;
      await db.delete(schema.promptPromotions).where(eq(schema.promptPromotions.challengerPromptVersionId, id));
      await db.delete(schema.promptPromotions).where(eq(schema.promptPromotions.championPromptVersionId, id));
      await db.delete(schema.promptVersions).where(eq(schema.promptVersions.id, id));
    }
  });

  async function seedTask() {
    const suiteId = createId<"BenchmarkSuiteId">();
    suiteIdsToClean.push(suiteId);
    await db.insert(schema.benchmarkSuites).values({
      id: suiteId,
      role: "STRATEGY_ARCHITECT",
      name: "Practice test suite",
      description: "Exercises submitPracticeRun/getScorecardForRole/decidePromptPromotion.",
    });

    const taskId = createId<"BenchmarkTaskId">();
    await db.insert(schema.benchmarkTasks).values({
      id: taskId,
      benchmarkSuiteId: suiteId,
      name: "Produce a deterministic state machine",
      taskInput: { prompt: "Describe the entry/exit state machine." },
      expectedOutput: { states: 3, deterministic: true },
    });

    return taskId;
  }

  async function seedPrompt(status: "DRAFT" | "CHALLENGER" | "APPROVED" = "DRAFT") {
    const { id } = await createPromptVersion(db, {
      role: "STRATEGY_ARCHITECT",
      semanticVersion: `0.${Date.now()}.0-test`,
      promptText: "You are the Strategy Architect.",
    });
    promptVersionIdsToClean.push(id);
    if (status === "CHALLENGER") await markPromptVersionAsChallenger(db, id);
    if (status === "APPROVED") await approvePromptVersion(db, id, createId<"UserId">());
    return id;
  }

  it("submitPracticeRun scores the candidate against the hidden expected output and persists the run", async () => {
    const taskId = await seedTask();
    const promptVersionId = await seedPrompt();

    const result = await submitPracticeRun(db, {
      benchmarkTaskId: taskId,
      promptVersionId,
      candidateOutput: { states: 3, deterministic: false },
      runByUserId: createId<"UserId">(),
    });

    expect(result.score).toBe(0.5);
    expect(result.matchedFields).toEqual(["states"]);
    expect(result.mismatchedFields).toEqual(["deterministic"]);

    const [row] = await db.select().from(schema.practiceRuns).where(eq(schema.practiceRuns.id, result.id));
    expect(row?.score).toBe("0.5000");
  });

  it("getScorecardForRole averages scores per prompt version", async () => {
    const taskId = await seedTask();
    const promptVersionId = await seedPrompt();

    await submitPracticeRun(db, { benchmarkTaskId: taskId, promptVersionId, candidateOutput: { states: 3, deterministic: true }, runByUserId: createId<"UserId">() });
    await submitPracticeRun(db, { benchmarkTaskId: taskId, promptVersionId, candidateOutput: { states: 0, deterministic: true }, runByUserId: createId<"UserId">() });

    const scorecard = await getScorecardForRole(db, "STRATEGY_ARCHITECT");
    const entry = scorecard.find((row) => row.promptVersionId === promptVersionId);
    expect(entry).toBeDefined();
    expect(entry!.sampleSize).toBe(2);
    expect(entry!.averageScore).toBeCloseTo(0.75);
  });

  it("decidePromptPromotion rejects a prompt that is not CHALLENGER", async () => {
    const promptVersionId = await seedPrompt("DRAFT");
    await expect(
      decidePromptPromotion(db, { challengerPromptVersionId: promptVersionId, decision: "PROMOTED", decidedByUserId: createId<"UserId">() }),
    ).rejects.toBeInstanceOf(ChallengerNotEligibleError);
  });

  it("decidePromptPromotion rejects a challenger with zero practice runs", async () => {
    const promptVersionId = await seedPrompt("CHALLENGER");
    await expect(
      decidePromptPromotion(db, { challengerPromptVersionId: promptVersionId, decision: "PROMOTED", decidedByUserId: createId<"UserId">() }),
    ).rejects.toBeInstanceOf(NoPracticeRunsError);
  });

  it("PROMOTED approves the challenger and deprecates the previous champion", async () => {
    const taskId = await seedTask();
    const championId = await seedPrompt("APPROVED");
    const challengerId = await seedPrompt("CHALLENGER");
    await submitPracticeRun(db, { benchmarkTaskId: taskId, promptVersionId: challengerId, candidateOutput: { states: 3, deterministic: true }, runByUserId: createId<"UserId">() });

    const decidedByUserId = createId<"UserId">();
    await decidePromptPromotion(db, { challengerPromptVersionId: challengerId, decision: "PROMOTED", decidedByUserId });

    const [challengerRow] = await db.select().from(schema.promptVersions).where(eq(schema.promptVersions.id, challengerId));
    expect(challengerRow?.status).toBe("APPROVED");
    const [championRow] = await db.select().from(schema.promptVersions).where(eq(schema.promptVersions.id, championId));
    expect(championRow?.status).toBe("DEPRECATED");

    const [promotionRow] = await db.select().from(schema.promptPromotions).where(eq(schema.promptPromotions.challengerPromptVersionId, challengerId));
    expect(promotionRow?.decision).toBe("PROMOTED");
    expect(promotionRow?.championPromptVersionId).toBe(championId);
    expect(promotionRow?.sampleSize).toBe(1);
  });

  it("REJECTED records the decision without changing prompt statuses", async () => {
    const taskId = await seedTask();
    const challengerId = await seedPrompt("CHALLENGER");
    await submitPracticeRun(db, { benchmarkTaskId: taskId, promptVersionId: challengerId, candidateOutput: { states: 0, deterministic: false }, runByUserId: createId<"UserId">() });

    await decidePromptPromotion(db, { challengerPromptVersionId: challengerId, decision: "REJECTED", decidedByUserId: createId<"UserId">() });

    const [challengerRow] = await db.select().from(schema.promptVersions).where(eq(schema.promptVersions.id, challengerId));
    expect(challengerRow?.status).toBe("CHALLENGER");

    const [promotionRow] = await db.select().from(schema.promptPromotions).where(eq(schema.promptPromotions.challengerPromptVersionId, challengerId));
    expect(promotionRow?.decision).toBe("REJECTED");
  });
});
