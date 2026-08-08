import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createId } from "@arf-os/contracts";
import { createDatabase, schema, type Database } from "@arf-os/db";
import { buildServer } from "../../src/server.js";
import { DevAuthProvider } from "../../src/dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;
const ROLE = "BACKTEST_ENGINEER";

describe.skipIf(!DATABASE_URL)("practice arena routes (requires a live DATABASE_URL)", () => {
  let db: Database;
  let app: FastifyInstance;
  const orgIdsToClean: string[] = [];
  const suiteIdsToClean: string[] = [];
  const promptVersionIdsToClean: string[] = [];

  beforeAll(async () => {
    ({ db } = createDatabase(DATABASE_URL!));
    app = await buildServer({ db, authProvider: new DevAuthProvider(), corsOrigins: ["*"] });
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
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

  async function seedMember() {
    const orgId = createId<"OrganisationId">();
    const userId = createId<"UserId">();
    const clerkUserId = `clerk_user_${userId}`;
    orgIdsToClean.push(orgId);
    await db.insert(schema.organisations).values({ id: orgId, name: "Practice Route Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.users).values({ id: userId, clerkUserId, email: "member@example.com" });
    await db.insert(schema.memberships).values({ id: createId<"MembershipId">(), organisationId: orgId, userId, role: "MEMBER" });
    return { orgId, token: clerkUserId };
  }

  async function seedBenchmarkTask(isHidden: boolean) {
    const suiteId = createId<"BenchmarkSuiteId">();
    suiteIdsToClean.push(suiteId);
    await db.insert(schema.benchmarkSuites).values({ id: suiteId, role: ROLE, name: "Route test suite", description: "Exercises apps/api's practice routes." });

    const taskId = createId<"BenchmarkTaskId">();
    await db.insert(schema.benchmarkTasks).values({
      id: taskId,
      benchmarkSuiteId: suiteId,
      name: "Route test task",
      taskInput: { prompt: "Reproduce the canonical result." },
      expectedOutput: { netProfit: 100, trades: 5 },
      isHidden,
    });
    return { suiteId, taskId };
  }

  function headers(token: string, orgId: string, idempotencyKey?: string) {
    return {
      authorization: `Bearer ${token}`,
      "x-organisation-id": orgId,
      ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
    };
  }

  it("creates a DRAFT prompt version and lists it for its role", async () => {
    const { orgId, token } = await seedMember();

    const created = await app.inject({
      method: "POST",
      url: "/v1/practice/prompt-versions",
      headers: headers(token, orgId),
      payload: { role: ROLE, semanticVersion: "0.1.0-route-test", promptText: "You are the Backtest Engineer." },
    });
    expect(created.statusCode).toBe(201);
    const { promptVersionId } = created.json();
    promptVersionIdsToClean.push(promptVersionId);

    const list = await app.inject({ method: "GET", url: `/v1/practice/roles/${ROLE}/prompt-versions`, headers: headers(token, orgId) });
    expect(list.statusCode).toBe(200);
    expect(list.json().items.some((p: { id: string; status: string }) => p.id === promptVersionId && p.status === "DRAFT")).toBe(true);
  });

  it("marking a prompt as CHALLENGER changes its status", async () => {
    const { orgId, token } = await seedMember();
    const created = await app.inject({
      method: "POST",
      url: "/v1/practice/prompt-versions",
      headers: headers(token, orgId),
      payload: { role: ROLE, semanticVersion: "0.2.0-route-test", promptText: "Challenger candidate." },
    });
    const { promptVersionId } = created.json();
    promptVersionIdsToClean.push(promptVersionId);

    const marked = await app.inject({ method: "POST", url: `/v1/practice/prompt-versions/${promptVersionId}/challenger`, headers: headers(token, orgId) });
    expect(marked.statusCode).toBe(200);
    expect(marked.json().status).toBe("CHALLENGER");
  });

  it("never returns a hidden benchmark task's expected output, but does return a visible one's", async () => {
    const { orgId, token } = await seedMember();
    const { taskId: hiddenTaskId } = await seedBenchmarkTask(true);
    const { taskId: visibleTaskId } = await seedBenchmarkTask(false);

    const suites = await app.inject({ method: "GET", url: `/v1/practice/roles/${ROLE}/benchmark-suites`, headers: headers(token, orgId) });
    expect(suites.statusCode).toBe(200);
    const allTasks = suites.json().items.flatMap((s: { tasks: unknown[] }) => s.tasks) as Array<{ id: string; expectedOutput?: unknown }>;
    const hiddenTask = allTasks.find((t) => t.id === hiddenTaskId);
    const visibleTask = allTasks.find((t) => t.id === visibleTaskId);
    expect(hiddenTask?.expectedOutput).toBeUndefined();
    expect(visibleTask?.expectedOutput).toEqual({ netProfit: 100, trades: 5 });
  });

  it("submits a practice run, scores it, and reflects it in the role scorecard", async () => {
    const { orgId, token } = await seedMember();
    const { taskId } = await seedBenchmarkTask(true);
    const promptCreated = await app.inject({
      method: "POST",
      url: "/v1/practice/prompt-versions",
      headers: headers(token, orgId),
      payload: { role: ROLE, semanticVersion: "0.3.0-route-test", promptText: "Scoring test candidate." },
    });
    const { promptVersionId } = promptCreated.json();
    promptVersionIdsToClean.push(promptVersionId);

    const run = await app.inject({
      method: "POST",
      url: `/v1/practice/benchmark-tasks/${taskId}/runs`,
      headers: headers(token, orgId, crypto.randomUUID()),
      payload: { promptVersionId, candidateOutput: { netProfit: 100, trades: 0 } },
    });
    expect(run.statusCode).toBe(201);
    expect(run.json().score).toBe(0.5);
    expect(run.json().matchedFields).toEqual(["netProfit"]);

    const scorecard = await app.inject({ method: "GET", url: `/v1/practice/roles/${ROLE}/scorecard`, headers: headers(token, orgId) });
    const entry = scorecard.json().items.find((e: { promptVersionId: string }) => e.promptVersionId === promptVersionId);
    expect(entry.sampleSize).toBe(1);
    expect(entry.averageScore).toBeCloseTo(0.5);
  });

  it("requires an Idempotency-Key header to submit a practice run", async () => {
    const { orgId, token } = await seedMember();
    const { taskId } = await seedBenchmarkTask(true);
    const response = await app.inject({
      method: "POST",
      url: `/v1/practice/benchmark-tasks/${taskId}/runs`,
      headers: headers(token, orgId),
      payload: { promptVersionId: createId<"PromptVersionId">(), candidateOutput: {} },
    });
    expect(response.statusCode).toBe(400);
  });

  it("promotes a challenger with practice runs, and rejects promoting a non-challenger", async () => {
    const { orgId, token } = await seedMember();
    const { taskId } = await seedBenchmarkTask(true);

    const draftCreated = await app.inject({
      method: "POST",
      url: "/v1/practice/prompt-versions",
      headers: headers(token, orgId),
      payload: { role: ROLE, semanticVersion: "0.4.0-route-test", promptText: "Not yet a challenger." },
    });
    const { promptVersionId: draftId } = draftCreated.json();
    promptVersionIdsToClean.push(draftId);

    const notAChallenger = await app.inject({
      method: "POST",
      url: "/v1/practice/prompt-promotions",
      headers: headers(token, orgId, crypto.randomUUID()),
      payload: { challengerPromptVersionId: draftId, decision: "PROMOTED" },
    });
    expect(notAChallenger.statusCode).toBe(400);
    expect(notAChallenger.json().code).toBe("NOT_A_CHALLENGER");

    const challengerCreated = await app.inject({
      method: "POST",
      url: "/v1/practice/prompt-versions",
      headers: headers(token, orgId),
      payload: { role: ROLE, semanticVersion: "0.5.0-route-test", promptText: "Ready to be promoted." },
    });
    const { promptVersionId: challengerId } = challengerCreated.json();
    promptVersionIdsToClean.push(challengerId);
    await app.inject({ method: "POST", url: `/v1/practice/prompt-versions/${challengerId}/challenger`, headers: headers(token, orgId) });
    await app.inject({
      method: "POST",
      url: `/v1/practice/benchmark-tasks/${taskId}/runs`,
      headers: headers(token, orgId, crypto.randomUUID()),
      payload: { promptVersionId: challengerId, candidateOutput: { netProfit: 100, trades: 5 } },
    });

    const promoted = await app.inject({
      method: "POST",
      url: "/v1/practice/prompt-promotions",
      headers: headers(token, orgId, crypto.randomUUID()),
      payload: { challengerPromptVersionId: challengerId, decision: "PROMOTED" },
    });
    expect(promoted.statusCode).toBe(201);
    expect(promoted.json().promptPromotionId).toBeTruthy();

    const [row] = await db.select().from(schema.promptVersions).where(eq(schema.promptVersions.id, challengerId));
    expect(row?.status).toBe("APPROVED");
  });
});
