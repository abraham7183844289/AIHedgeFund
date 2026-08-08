import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { idempotencyRecords } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import { ProblemDetailsError } from "./problem-details.js";

/** CLAUDE.md section 17.5: "Persist the key, actor, request hash, and response reference. Reject key reuse with a different request body." */
export function hashRequestBody(body: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(body ?? {})).digest("hex")}`;
}

export type IdempotencyOutcome<T> = { kind: "REPLAY"; response: T } | { kind: "FRESH"; recordResponse: (response: T) => Promise<void> };

/**
 * Looks up an existing idempotency_records row for `key`. If one exists
 * with a matching request hash, the caller should return the cached
 * response without re-running the command (a true replay). A matching
 * key with a *different* request hash is rejected outright -- reusing
 * an Idempotency-Key for a different request is a client error, not
 * something this function silently allows.
 */
export async function beginIdempotentCommand<T>(
  db: Database,
  key: string,
  actorId: string,
  requestHash: string,
): Promise<IdempotencyOutcome<T>> {
  const [existing] = await db.select().from(idempotencyRecords).where(eq(idempotencyRecords.key, key)).limit(1);

  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new ProblemDetailsError(409, "IDEMPOTENCY_KEY_REUSED", "Idempotency-Key reused with a different request", "This Idempotency-Key was already used for a different request body.");
    }
    return { kind: "REPLAY", response: JSON.parse(existing.responseRef ?? "null") as T };
  }

  return {
    kind: "FRESH",
    recordResponse: async (response: T) => {
      await db.insert(idempotencyRecords).values({
        id: createId<"IdempotencyRecordId">(),
        key,
        actorId,
        requestHash,
        responseRef: JSON.stringify(response),
      });
    },
  };
}
