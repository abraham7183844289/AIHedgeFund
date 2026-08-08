import { desc, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { pineRevisions } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import { hashPineSource } from "./hash.js";
import { lintPineSource, type PineLintContext, type PineLintFinding } from "./lint.js";
import type { PineManifest } from "./manifest.js";

/** Thrown when lintPineSource reports hard errors (CLAUDE.md 12.2) — a Pine revision that fails a hard error is never persisted. */
export class PineLintError extends Error {
  constructor(public readonly findings: PineLintFinding[]) {
    super(`Pine source failed lint with ${findings.length} hard error(s): ${findings.map((f) => f.code).join(", ")}`);
    this.name = "PineLintError";
  }
}

export interface CreatePineRevisionInput {
  strategyVersionId: string;
  source: string;
  manifest: PineManifest;
  /** The object-storage key the caller already wrote `source`'s exact bytes to (CLAUDE.md 9.1: object storage is authoritative for Pine source bundles). This function stores the pointer only, never the bytes. */
  sourceObjectKey: string;
  manifestObjectKey?: string;
  compileReportObjectKey?: string;
  generatedByAgentRunId?: string;
  humanReviewed?: boolean;
  /**
   * The identity string `source` is expected to declare (CLAUDE.md 12.2:
   * "missing source/SDL identity") — typically the strategy_version's
   * SDL/definitionHash, since that's what a Pine Engineer generates
   * against and can know in advance. Deliberately NOT the hash of
   * `source` itself: that hash is computed below and is only known
   * *after* the exact bytes exist, so a source file cannot embed its own
   * content hash (a self-referential fixed point) — it can only declare
   * which already-known SDL it was built from.
   */
  declaredIdentity?: string;
  lintContext?: Omit<PineLintContext, "sourceHash">;
}

export interface CreatePineRevisionResult {
  id: string;
  pineVersion: number;
  sourceHash: string;
  warnings: PineLintFinding[];
}

/**
 * CLAUDE.md section 12's "Pine source and manifest storage." A single
 * strategy_versions row may accumulate several pine_revisions during
 * PINE_DEVELOPMENT (pineVersion increments per strategyVersionId) before
 * the version moves on to TRADINGVIEW_VERIFICATION — see schema/strategy.ts's
 * comment on pine_revisions. Every revision is linted before it is
 * stored; hard errors (12.2) reject the write entirely via PineLintError,
 * warnings (12.3) are returned to the caller but do not block storage.
 */
export async function createPineRevision(db: Database, input: CreatePineRevisionInput): Promise<CreatePineRevisionResult> {
  const sourceHash = hashPineSource(input.source);
  const { errors, warnings } = lintPineSource(input.source, input.manifest, {
    ...input.lintContext,
    ...(input.declaredIdentity !== undefined ? { sourceHash: input.declaredIdentity } : {}),
  });
  if (errors.length > 0) {
    throw new PineLintError(errors);
  }

  const [latest] = await db
    .select({ pineVersion: pineRevisions.pineVersion })
    .from(pineRevisions)
    .where(eq(pineRevisions.strategyVersionId, input.strategyVersionId))
    .orderBy(desc(pineRevisions.pineVersion))
    .limit(1);
  const pineVersion = (latest?.pineVersion ?? 0) + 1;

  const id = createId<"PineRevisionId">();
  await db.insert(pineRevisions).values({
    id,
    strategyVersionId: input.strategyVersionId,
    pineVersion,
    sourceHash,
    sourceObjectKey: input.sourceObjectKey,
    manifestObjectKey: input.manifestObjectKey ?? null,
    compileReportObjectKey: input.compileReportObjectKey ?? null,
    generatedByAgentRunId: input.generatedByAgentRunId ?? null,
    humanReviewed: input.humanReviewed ?? false,
  });

  return { id, pineVersion, sourceHash, warnings };
}

export async function getLatestPineRevision(db: Database, strategyVersionId: string) {
  const [row] = await db
    .select()
    .from(pineRevisions)
    .where(eq(pineRevisions.strategyVersionId, strategyVersionId))
    .orderBy(desc(pineRevisions.pineVersion))
    .limit(1);
  return row;
}
