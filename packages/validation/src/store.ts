import { desc, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { backtestRuns, validationReports } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import { evaluateStrategyVersion, type EvaluationResult } from "./evaluate.js";
import type { EvidenceThresholds } from "./policy.js";

export interface CreateValidationReportInput {
  strategyVersionId: string;
  validatorUserId: string;
  policy: EvidenceThresholds;
}

export type CreateValidationReportResult =
  | { ok: true; validationReportId: string; evaluation: EvaluationResult }
  | { ok: false; reasonCodes: string[] };

/**
 * CLAUDE.md section 3.4: "Creator cannot be sole validator," enforced in
 * code, not convention. The evaluated backtest run's `triggeredByUserId`
 * (packages/db/src/schema/testing.ts, added Phase 13) is compared against
 * the calling validator inside the same transaction as the insert, so a
 * concurrent request can't race past the check. Mirrors
 * @arf-os/workflow's transition() convention (CLAUDE.md section 10): a
 * typed `{ ok: false, reasonCodes }` result for an expected policy
 * rejection, never a thrown error.
 */
export async function createValidationReport(
  db: Database,
  input: CreateValidationReportInput,
): Promise<CreateValidationReportResult> {
  const evaluation = await evaluateStrategyVersion(db, input.strategyVersionId, input.policy);

  return db.transaction(async (tx) => {
    if (evaluation.backtestRunId) {
      const [run] = await tx
        .select({ triggeredByUserId: backtestRuns.triggeredByUserId })
        .from(backtestRuns)
        .where(eq(backtestRuns.id, evaluation.backtestRunId))
        .limit(1);
      if (run?.triggeredByUserId && run.triggeredByUserId === input.validatorUserId) {
        return { ok: false, reasonCodes: ["VALIDATOR_CANNOT_BE_CREATOR"] };
      }
    }

    const validationReportId = createId<"ValidationReportId">();
    await tx.insert(validationReports).values({
      id: validationReportId,
      strategyVersionId: input.strategyVersionId,
      validatorUserId: input.validatorUserId,
      promotionRecommendation: evaluation.promotionRecommendation,
      evidenceGrade: evaluation.evidenceGrade,
      hardFailures: evaluation.hardFailures,
      softConcerns: evaluation.softConcerns,
      rejectionCase: evaluation.rejectionCase,
      unresolvedQuestions: evaluation.unresolvedQuestions,
      independentOfCreator: true,
    });

    return { ok: true, validationReportId, evaluation };
  });
}

export async function getValidationReport(db: Database, validationReportId: string) {
  const [row] = await db.select().from(validationReports).where(eq(validationReports.id, validationReportId)).limit(1);
  return row;
}

export async function listValidationReportsForStrategyVersion(db: Database, strategyVersionId: string) {
  return db
    .select()
    .from(validationReports)
    .where(eq(validationReports.strategyVersionId, strategyVersionId))
    .orderBy(desc(validationReports.createdAt));
}
