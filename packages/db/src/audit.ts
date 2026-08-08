import { and, desc, eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import type { Database } from "./client.js";
import { auditEvents } from "./schema/governance.js";

/**
 * The 10 audit categories from spec section 17.4. Exported as a
 * documentation/autocomplete aid for callers choosing an `action` string —
 * `action` itself stays an open text column, not a DB enum, matching the
 * precedent already documented for this table (packages/db/README.md).
 * There is no structural link enforced between a category here and any
 * particular `action` value.
 */
export const AUDIT_CATEGORIES = [
  "Authentication",
  "Data access to protected segments",
  "Source changes",
  "State transitions",
  "Policy changes",
  "Prompt promotions",
  "Human overrides",
  "Report uploads",
  "Webhook-token changes",
  "Export actions",
] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export interface WriteAuditEventInput {
  actorType: "USER" | "AGENT" | "SYSTEM";
  actorId: string;
  action: string;
  aggregateType: string;
  aggregateId: string;
  priorStateSummary?: unknown;
  newStateSummary?: unknown;
  reason?: string;
  traceId: string;
}

/**
 * The only sanctioned way to write an audit_events row. Per CLAUDE.md
 * section 9.4, audit tables are append-only "through the application" —
 * this function is that application boundary. (The database itself also
 * enforces append-only at the row level via the RULEs added in migration
 * 0001 — see packages/db/README.md.)
 */
export async function writeAuditEvent(db: Database, input: WriteAuditEventInput): Promise<string> {
  const id = createId<"AuditEventId">();
  await db.insert(auditEvents).values({
    id,
    actorType: input.actorType,
    actorId: input.actorId,
    action: input.action,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    priorStateSummary: input.priorStateSummary ?? null,
    newStateSummary: input.newStateSummary ?? null,
    reason: input.reason ?? null,
    traceId: input.traceId,
  });
  return id;
}

export async function getAuditTrailForAggregate(
  db: Database,
  aggregateType: string,
  aggregateId: string,
) {
  return db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.aggregateType, aggregateType), eq(auditEvents.aggregateId, aggregateId)))
    .orderBy(desc(auditEvents.createdAt));
}

export async function getAuditTrailForActor(db: Database, actorType: string, actorId: string) {
  return db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.actorType, actorType), eq(auditEvents.actorId, actorId)))
    .orderBy(desc(auditEvents.createdAt));
}
