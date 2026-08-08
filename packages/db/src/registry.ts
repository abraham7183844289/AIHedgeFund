import { desc, eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import type { Database } from "./client.js";
import { strategies, strategyDefinitions, strategyLineage, strategyVersions } from "./schema/strategy.js";

/** Thrown when attachStrategyDefinition is called twice for the same version. */
export class DuplicateStrategyDefinitionError extends Error {
  constructor(strategyVersionId: string) {
    super(`Strategy version ${strategyVersionId} already has an attached definition.`);
    this.name = "DuplicateStrategyDefinitionError";
  }
}

export interface CreateStrategyInput {
  organisationId: string;
  campaignId: string;
  name: string;
}

export async function createStrategy(db: Database, input: CreateStrategyInput): Promise<{ id: string }> {
  const id = createId<"StrategyId">();
  await db.insert(strategies).values({
    id,
    organisationId: input.organisationId,
    campaignId: input.campaignId,
    name: input.name,
  });
  return { id };
}

/**
 * Spec section 5.2's version-branching lineage fields, required whenever
 * parentVersionId is set — a new version branching from a parent without
 * recording what changed and why is exactly the silent-mutation failure
 * mode CLAUDE.md section 3.1 exists to prevent.
 */
export interface CreateStrategyVersionLineageInput {
  changeCategory: string;
  changedFields: string[];
  evidenceIds?: string[];
  contaminatedDatasetIds?: string[];
  protectedHoldoutAssignment?: string | null;
}

export interface CreateStrategyVersionInput {
  strategyId: string;
  parentVersionId?: string | null;
  definitionHash: string;
  pineSourceHash?: string | null;
  manifestHash?: string | null;
  createdByAgentRunId?: string | null;
  changeReason: string;
  contaminatedDatasetIds?: string[];
  lineage?: CreateStrategyVersionLineageInput;
}

/**
 * The core registry operation. Per CLAUDE.md section 9.3, strategy-version
 * creation plus lineage is one of the named required transaction pairs —
 * both inserts happen atomically, or neither does. version_number is
 * computed as (current max for this strategy) + 1 inside the same
 * transaction so concurrent creations can't race to the same number.
 * `status` is left null (see schema/strategy.ts) — a brand new version has
 * not earned any approval-level status yet.
 */
export async function createStrategyVersion(
  db: Database,
  input: CreateStrategyVersionInput,
): Promise<{ id: string; versionNumber: number }> {
  if (input.parentVersionId && !input.lineage) {
    throw new Error("lineage is required when parentVersionId is set (CLAUDE.md section 5.2).");
  }

  return db.transaction(async (tx) => {
    const [latest] = await tx
      .select({ versionNumber: strategyVersions.versionNumber })
      .from(strategyVersions)
      .where(eq(strategyVersions.strategyId, input.strategyId))
      .orderBy(desc(strategyVersions.versionNumber))
      .limit(1);
    const versionNumber = (latest?.versionNumber ?? 0) + 1;

    const id = createId<"StrategyVersionId">();
    await tx.insert(strategyVersions).values({
      id,
      strategyId: input.strategyId,
      parentVersionId: input.parentVersionId ?? null,
      versionNumber,
      status: null,
      definitionHash: input.definitionHash,
      pineSourceHash: input.pineSourceHash ?? null,
      manifestHash: input.manifestHash ?? null,
      createdByAgentRunId: input.createdByAgentRunId ?? null,
      changeReason: input.changeReason,
      contaminatedDatasetIds: input.contaminatedDatasetIds ?? [],
    });

    if (input.parentVersionId && input.lineage) {
      await tx.insert(strategyLineage).values({
        id: createId<"StrategyLineageId">(),
        strategyVersionId: id,
        parentVersionId: input.parentVersionId,
        changeCategory: input.lineage.changeCategory,
        changedFields: input.lineage.changedFields,
        evidenceIds: input.lineage.evidenceIds ?? [],
        contaminatedDatasetIds: input.lineage.contaminatedDatasetIds ?? [],
        protectedHoldoutAssignment: input.lineage.protectedHoldoutAssignment ?? null,
      });
    }

    return { id, versionNumber };
  });
}

export interface AttachStrategyDefinitionInput {
  strategyVersionId: string;
  sdl: unknown;
  sdlHash: string;
}

/**
 * Attaches the immutable SDL document to a version. The unique index on
 * strategy_definitions.strategy_version_id (schema/strategy.ts) is what
 * actually enforces "at most one" — this function just gives the unique-
 * violation a clear, typed error instead of a raw Postgres error code.
 */
export async function attachStrategyDefinition(
  db: Database,
  input: AttachStrategyDefinitionInput,
): Promise<{ id: string }> {
  const id = createId<"StrategyDefinitionId">();
  try {
    await db.insert(strategyDefinitions).values({
      id,
      strategyVersionId: input.strategyVersionId,
      sdl: input.sdl,
      sdlHash: input.sdlHash,
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "23505") {
      throw new DuplicateStrategyDefinitionError(input.strategyVersionId);
    }
    throw error;
  }
  return { id };
}

export async function getLatestVersionNumber(db: Database, strategyId: string): Promise<number> {
  const [latest] = await db
    .select({ versionNumber: strategyVersions.versionNumber })
    .from(strategyVersions)
    .where(eq(strategyVersions.strategyId, strategyId))
    .orderBy(desc(strategyVersions.versionNumber))
    .limit(1);
  return latest?.versionNumber ?? 0;
}

export async function getVersionLineage(db: Database, strategyVersionId: string) {
  const [row] = await db
    .select()
    .from(strategyLineage)
    .where(eq(strategyLineage.strategyVersionId, strategyVersionId))
    .limit(1);
  return row;
}
