import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, type Database } from "../../src/client.js";
import { benchmarkSuites, benchmarkTasks, practiceRuns, promptPromotions, promptVersions } from "../../src/schema/index.js";

const DATABASE_URL = process.env.DATABASE_URL;

/**
 * Migration 0018 (packages/db/migrations/0018_practice_evidence_append_only.sql)
 * blocks UPDATE against practice_runs and prompt_promotions -- the same
 * pattern already proven for paper_orders/paper_fills/forward_equity_points
 * (migration 0015). benchmark_suites and benchmark_tasks are deliberately
 * NOT blocked: they're admin-curated registry data, not research evidence.
 */
describe.skipIf(!DATABASE_URL)("practice arena tables append-only enforcement (requires a live DATABASE_URL)", () => {
  let db: Database;
  const promptVersionIdsToClean: string[] = [];
  const benchmarkSuiteIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (benchmarkSuiteIdsToClean.length > 0) {
      const id = benchmarkSuiteIdsToClean.pop()!;
      await db.delete(benchmarkSuites).where(eq(benchmarkSuites.id, id));
    }
    while (promptVersionIdsToClean.length > 0) {
      const id = promptVersionIdsToClean.pop()!;
      // prompt_promotions has no cascade FK to prompt_versions (a promotion
      // decision should outlive the prompt it decided about) -- clean it up
      // explicitly first, same reasoning as forward.test.ts's outbox_events note.
      await db.delete(promptPromotions).where(eq(promptPromotions.challengerPromptVersionId, id));
      await db.delete(promptVersions).where(eq(promptVersions.id, id));
    }
  });

  async function seedTaskAndPrompt() {
    const suiteId = createId<"BenchmarkSuiteId">();
    benchmarkSuiteIdsToClean.push(suiteId);
    await db.insert(benchmarkSuites).values({
      id: suiteId,
      role: "IDEA_SCOUT",
      name: "Append-Only Test Suite",
      description: "Exercises the practice-arena append-only migration.",
    });

    const taskId = createId<"BenchmarkTaskId">();
    await db.insert(benchmarkTasks).values({
      id: taskId,
      benchmarkSuiteId: suiteId,
      name: "Identify the falsifiable claim",
      taskInput: { prompt: "Given this idea, extract the falsifiable claim." },
      expectedOutput: { falsifiableClaim: "BTC funding rate mean-reverts within 8h" },
    });

    const promptVersionId = createId<"PromptVersionId">();
    promptVersionIdsToClean.push(promptVersionId);
    await db.insert(promptVersions).values({
      id: promptVersionId,
      role: "IDEA_SCOUT",
      semanticVersion: "0.1.0-test",
      contentHash: `sha256:test-${promptVersionId}`,
      promptText: "You are an idea scout.",
      status: "CHALLENGER",
    });

    return { taskId, promptVersionId };
  }

  it("the database itself rejects UPDATE against practice_runs", async () => {
    const { taskId, promptVersionId } = await seedTaskAndPrompt();

    const runId = createId<"PracticeRunId">();
    await db.insert(practiceRuns).values({
      id: runId,
      benchmarkTaskId: taskId,
      promptVersionId,
      candidateOutput: { falsifiableClaim: "BTC funding rate mean-reverts within 8h" },
      score: "1.0000",
      matchedFields: ["falsifiableClaim"],
      mismatchedFields: [],
      runByUserId: createId<"UserId">(),
    });

    await db.execute(sql`UPDATE practice_runs SET score = '0' WHERE id = ${runId}`);
    const [row] = await db.select().from(practiceRuns).where(eq(practiceRuns.id, runId));
    expect(row?.score).toBe("1.0000");
  });

  it("the database itself rejects UPDATE against prompt_promotions", async () => {
    const { promptVersionId } = await seedTaskAndPrompt();

    const promotionId = createId<"PromptPromotionId">();
    await db.insert(promptPromotions).values({
      id: promotionId,
      role: "IDEA_SCOUT",
      challengerPromptVersionId: promptVersionId,
      challengerAverageScore: "0.9000",
      sampleSize: 3,
      decision: "PROMOTED",
      decidedByUserId: createId<"UserId">(),
    });

    await db.execute(sql`UPDATE prompt_promotions SET decision = 'REJECTED' WHERE id = ${promotionId}`);
    const [row] = await db.select().from(promptPromotions).where(eq(promptPromotions.id, promotionId));
    expect(row?.decision).toBe("PROMOTED");
  });

  it("benchmark_suites and benchmark_tasks ARE updatable (admin-curated registry data, not evidence)", async () => {
    const { taskId } = await seedTaskAndPrompt();

    await db.update(benchmarkTasks).set({ name: "Renamed task" }).where(eq(benchmarkTasks.id, taskId));
    const [row] = await db.select().from(benchmarkTasks).where(eq(benchmarkTasks.id, taskId));
    expect(row?.name).toBe("Renamed task");
  });
});
