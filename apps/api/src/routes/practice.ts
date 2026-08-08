import type { FastifyInstance } from "fastify";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import type { AuthProvider } from "@arf-os/auth";
import { AgentRoleSchema } from "@arf-os/contracts";
import {
  createPromptVersion,
  markPromptVersionAsChallenger,
  listPromptVersionsForRole,
  submitPracticeRun,
  getScorecardForRole,
  decidePromptPromotion,
  BenchmarkTaskNotFoundError,
  PromptVersionNotFoundError,
  ChallengerNotEligibleError,
  NoPracticeRunsError,
} from "@arf-os/agent-runtime";
import { createAuthPreHandler } from "../auth.js";
import { NotFoundProblem, ProblemDetailsError } from "../problem-details.js";
import { beginIdempotentCommand, hashRequestBody } from "../idempotency.js";

const RoleParamSchema = z.object({ role: AgentRoleSchema });

const CreatePromptVersionSchema = z.object({
  role: AgentRoleSchema,
  semanticVersion: z.string().min(1),
  promptText: z.string().min(1),
});

const SubmitPracticeRunSchema = z.object({
  promptVersionId: z.string().uuid(),
  candidateOutput: z.unknown(),
});

const DecidePromptPromotionSchema = z.object({
  challengerPromptVersionId: z.string().uuid(),
  decision: z.enum(["PROMOTED", "REJECTED"]),
});

/**
 * Spec section 10/14.4/15.13's practice arena (CLAUDE.md section 27 item
 * 16), scoped per @arf-os/agent-runtime's README: benchmark suites/tasks
 * are admin-curated fixtures (seeded via infra/seed.ts, no create-suite
 * UI this phase -- same "registry, not a full CRUD screen" precedent as
 * the Backtest Lab's dataset selection), practice runs are human- or
 * future-agent-supplied candidate outputs scored deterministically
 * server-side, and prompt promotion is always a human decision
 * (`decidedByUserId`), never automatic.
 */
export function registerPracticeRoutes(app: FastifyInstance, db: Database, authProvider: AuthProvider): void {
  const requireAuth = createAuthPreHandler(db, authProvider);

  app.get<{ Params: { role: string } }>("/v1/practice/roles/:role/benchmark-suites", { preHandler: requireAuth }, async (request) => {
    const { role } = RoleParamSchema.parse(request.params);
    const suites = await db.select().from(schema.benchmarkSuites).where(eq(schema.benchmarkSuites.role, role)).orderBy(asc(schema.benchmarkSuites.createdAt));

    const items = await Promise.all(
      suites.map(async (suite) => {
        const tasks = await db
          .select()
          .from(schema.benchmarkTasks)
          .where(eq(schema.benchmarkTasks.benchmarkSuiteId, suite.id))
          .orderBy(asc(schema.benchmarkTasks.createdAt));
        return {
          ...suite,
          // Blind-task rule (spec section 10.3/15.13's "hidden versus visible
          // tasks"): a hidden task's expectedOutput is never sent to the client.
          tasks: tasks.map((task) => (task.isHidden ? { ...task, expectedOutput: undefined } : task)),
        };
      }),
    );
    return { items };
  });

  app.get<{ Params: { id: string } }>("/v1/practice/benchmark-tasks/:id", { preHandler: requireAuth }, async (request) => {
    const [task] = await db.select().from(schema.benchmarkTasks).where(eq(schema.benchmarkTasks.id, request.params.id)).limit(1);
    if (!task) throw new NotFoundProblem("benchmark task", request.params.id);
    return { task: task.isHidden ? { ...task, expectedOutput: undefined } : task };
  });

  app.post("/v1/practice/prompt-versions", { preHandler: requireAuth }, async (request, reply) => {
    const body = CreatePromptVersionSchema.parse(request.body);
    const { id } = await createPromptVersion(db, body);
    reply.status(201);
    return { promptVersionId: id };
  });

  app.post<{ Params: { id: string } }>("/v1/practice/prompt-versions/:id/challenger", { preHandler: requireAuth }, async (request) => {
    await markPromptVersionAsChallenger(db, request.params.id);
    return { status: "CHALLENGER" };
  });

  app.get<{ Params: { role: string } }>("/v1/practice/roles/:role/prompt-versions", { preHandler: requireAuth }, async (request) => {
    const { role } = RoleParamSchema.parse(request.params);
    const items = await listPromptVersionsForRole(db, role);
    return { items };
  });

  app.get<{ Params: { role: string } }>("/v1/practice/roles/:role/scorecard", { preHandler: requireAuth }, async (request) => {
    const { role } = RoleParamSchema.parse(request.params);
    const items = await getScorecardForRole(db, role);
    return { items };
  });

  app.post<{ Params: { id: string } }>("/v1/practice/benchmark-tasks/:id/runs", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.authContext!;
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length === 0) {
      throw new ProblemDetailsError(400, "MISSING_IDEMPOTENCY_KEY", "Missing Idempotency-Key", "This command requires an Idempotency-Key header.");
    }
    const body = SubmitPracticeRunSchema.parse(request.body);
    const requestHash = hashRequestBody(body);

    const outcome = await beginIdempotentCommand<{ practiceRunId: string; score: number; matchedFields: string[]; mismatchedFields: string[] }>(
      db,
      idempotencyKey,
      auth.userId,
      requestHash,
    );
    if (outcome.kind === "REPLAY") return outcome.response;

    const result = await submitPracticeRun(db, {
      benchmarkTaskId: request.params.id,
      promptVersionId: body.promptVersionId,
      candidateOutput: body.candidateOutput,
      runByUserId: auth.userId,
    }).catch((error: unknown) => {
      if (error instanceof BenchmarkTaskNotFoundError) throw new NotFoundProblem("benchmark task", request.params.id);
      if (error instanceof PromptVersionNotFoundError) throw new NotFoundProblem("prompt version", body.promptVersionId);
      throw error;
    });

    const response = { practiceRunId: result.id, score: result.score, matchedFields: result.matchedFields, mismatchedFields: result.mismatchedFields };
    await outcome.recordResponse(response);
    reply.status(201);
    return response;
  });

  app.post("/v1/practice/prompt-promotions", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.authContext!;
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length === 0) {
      throw new ProblemDetailsError(400, "MISSING_IDEMPOTENCY_KEY", "Missing Idempotency-Key", "This command requires an Idempotency-Key header.");
    }
    const body = DecidePromptPromotionSchema.parse(request.body);
    const requestHash = hashRequestBody(body);

    const outcome = await beginIdempotentCommand<{ promptPromotionId: string }>(db, idempotencyKey, auth.userId, requestHash);
    if (outcome.kind === "REPLAY") return outcome.response;

    const { id } = await decidePromptPromotion(db, {
      challengerPromptVersionId: body.challengerPromptVersionId,
      decision: body.decision,
      decidedByUserId: auth.userId,
    }).catch((error: unknown) => {
      if (error instanceof PromptVersionNotFoundError) throw new NotFoundProblem("prompt version", body.challengerPromptVersionId);
      if (error instanceof ChallengerNotEligibleError) throw new ProblemDetailsError(400, "NOT_A_CHALLENGER", "Prompt version is not a challenger", error.message);
      if (error instanceof NoPracticeRunsError) throw new ProblemDetailsError(400, "NO_PRACTICE_RUNS", "Challenger has no practice runs", error.message);
      throw error;
    });

    const response = { promptPromotionId: id };
    await outcome.recordResponse(response);
    reply.status(201);
    return response;
  });
}
