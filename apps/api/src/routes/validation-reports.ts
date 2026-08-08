import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import type { AuthProvider } from "@arf-os/auth";
import { createValidationReport, getValidationReport, listValidationReportsForStrategyVersion, DEFAULT_DISCOVERY_POLICY } from "@arf-os/validation";
import { createAuthPreHandler } from "../auth.js";
import { NotFoundProblem, ProblemDetailsError } from "../problem-details.js";
import { beginIdempotentCommand, hashRequestBody } from "../idempotency.js";

const CreateValidationReportSchema = z.object({});

/**
 * CLAUDE.md section 27 item 13's narrowed Validation Lab scope (see
 * packages/validation/README.md): a single strategy's latest version,
 * evaluated against one named policy (DEFAULT_DISCOVERY_POLICY), not a
 * policy-selection UI. The POST route follows the same
 * Idempotency-Key pattern as backtest-runs (CLAUDE.md section 17.5).
 * CLAUDE.md section 3.4's role separation ("creator cannot be sole
 * validator") is enforced inside @arf-os/validation's
 * createValidationReport, not here -- this handler only maps its typed
 * rejection onto a problem-details response.
 */
export function registerValidationReportRoutes(app: FastifyInstance, db: Database, authProvider: AuthProvider): void {
  const requireAuth = createAuthPreHandler(db, authProvider);

  app.post<{ Params: { id: string } }>("/v1/strategies/:id/validation-reports", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.authContext!;
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length === 0) {
      throw new ProblemDetailsError(400, "MISSING_IDEMPOTENCY_KEY", "Missing Idempotency-Key", "This command requires an Idempotency-Key header.");
    }
    const body = CreateValidationReportSchema.parse(request.body ?? {});
    const requestHash = hashRequestBody(body);

    const outcome = await beginIdempotentCommand<{ validationReportId: string }>(db, idempotencyKey, auth.userId, requestHash);
    if (outcome.kind === "REPLAY") {
      return outcome.response;
    }

    const { latestVersion } = await loadStrategyContext(db, request.params.id, auth.organisationId);
    if (!latestVersion) {
      throw new ProblemDetailsError(400, "NO_STRATEGY_VERSION", "Strategy has no version yet", "Cannot validate a strategy before a version exists.");
    }

    const result = await createValidationReport(db, {
      strategyVersionId: latestVersion.id,
      validatorUserId: auth.userId,
      policy: DEFAULT_DISCOVERY_POLICY,
    });

    if (!result.ok) {
      throw new ProblemDetailsError(
        409,
        result.reasonCodes[0] ?? "VALIDATION_REPORT_REJECTED",
        "Validation report rejected",
        result.reasonCodes.includes("VALIDATOR_CANNOT_BE_CREATOR")
          ? "The validator must be a different user than whoever triggered the backtest run being evaluated."
          : "The validation report could not be created.",
      );
    }

    const response = { validationReportId: result.validationReportId };
    await outcome.recordResponse(response);
    reply.status(201);
    return response;
  });

  app.get<{ Params: { id: string } }>("/v1/strategies/:id/validation-reports", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const { latestVersion } = await loadStrategyContext(db, request.params.id, auth.organisationId);
    if (!latestVersion) return { items: [] };

    const rows = await listValidationReportsForStrategyVersion(db, latestVersion.id);
    return { items: rows };
  });

  app.get<{ Params: { id: string } }>("/v1/validation-reports/:id", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const row = await getValidationReport(db, request.params.id);
    if (!row) throw new NotFoundProblem("validation report", request.params.id);

    // Organisation scoping: a validation_reports row has no direct organisation_id column, so ownership is checked by walking strategy_version -> strategy -> organisation_id, the same cascade backtest-runs.ts uses.
    const [version] = await db.select().from(schema.strategyVersions).where(eq(schema.strategyVersions.id, row.strategyVersionId)).limit(1);
    const [strategy] = version
      ? await db.select().from(schema.strategies).where(and(eq(schema.strategies.id, version.strategyId), eq(schema.strategies.organisationId, auth.organisationId))).limit(1)
      : [];
    if (!strategy) throw new NotFoundProblem("validation report", request.params.id);

    return { report: row };
  });
}

async function loadStrategyContext(db: Database, strategyId: string, organisationId: string) {
  const [strategy] = await db
    .select()
    .from(schema.strategies)
    .where(and(eq(schema.strategies.id, strategyId), eq(schema.strategies.organisationId, organisationId)))
    .limit(1);
  if (!strategy) throw new NotFoundProblem("strategy", strategyId);

  const [latestVersion] = await db
    .select()
    .from(schema.strategyVersions)
    .where(eq(schema.strategyVersions.strategyId, strategy.id))
    .orderBy(desc(schema.strategyVersions.versionNumber))
    .limit(1);

  return { strategy, latestVersion: latestVersion ?? null };
}
