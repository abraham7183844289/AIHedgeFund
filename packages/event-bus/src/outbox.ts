import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { outboxEvents } from "@arf-os/db";
import { createId, DOMAIN_EVENT_SCHEMA_VERSION, DomainEventSchema, type DomainEvent } from "@arf-os/contracts";

export interface PublishDomainEventInput {
  eventType: string;
  eventTypeVersion: string;
  aggregateId: string;
  aggregateVersion: number;
  correlationId: string;
  causationId?: string | null;
  actor: { type: "USER" | "AGENT" | "SYSTEM"; id: string };
  payload: unknown;
  traceId: string;
}

/**
 * CLAUDE.md section 9.3: "Use an outbox table when a domain event must
 * be emitted reliably after a transaction." `db` may be a transaction
 * handle -- the caller is responsible for calling this inside the same
 * transaction as whatever state change the event describes, so the
 * event write commits atomically with it (or not at all). `payload`
 * stored on the row is a full, Zod-validated `DomainEventSchema`
 * envelope (Phase 1) -- `event_type`/`aggregate_id` columns are purely
 * denormalised for querying without parsing JSON (platform.ts's own
 * doc comment).
 */
export async function publishDomainEvent(db: Database, input: PublishDomainEventInput): Promise<{ id: string }> {
  const eventId = createId<"DomainEventId">();
  const event: DomainEvent = DomainEventSchema.parse({
    schemaVersion: DOMAIN_EVENT_SCHEMA_VERSION,
    eventId,
    eventType: input.eventType,
    eventTypeVersion: input.eventTypeVersion,
    aggregateId: input.aggregateId,
    aggregateVersion: input.aggregateVersion,
    correlationId: input.correlationId,
    causationId: input.causationId ?? null,
    actor: input.actor,
    timestamp: new Date().toISOString(),
    payload: input.payload,
    traceId: input.traceId,
  });

  await db.insert(outboxEvents).values({
    id: eventId,
    eventType: input.eventType,
    aggregateId: input.aggregateId,
    payload: event,
  });

  return { id: eventId };
}

export interface ProcessNextPendingEventResult {
  processed: boolean;
  eventId?: string;
  error?: unknown;
}

/**
 * No Redis/BullMQ in this environment (see apps/worker-forward's README
 * "Known limitations") -- this is the queue. Claims at most one
 * undispatched row of the given `eventType` via `SELECT ... FOR UPDATE
 * SKIP LOCKED` (safe under concurrent pollers: two workers never claim
 * the same row, and a locked-but-not-yet-committed row is invisible to
 * everyone else rather than blocking them), runs `handler` against it
 * inside that same transaction, and only marks the row dispatched if
 * the handler succeeds. A throwing handler rolls the whole transaction
 * back -- the claim itself undoes, so the row is still `dispatched:
 * false` and will be retried by the next poll -- and `attempts` is
 * incremented afterwards, in a separate statement (it must survive the
 * rollback, so it can't be part of the same transaction).
 */
export async function processNextPendingEvent(
  db: Database,
  eventType: string,
  handler: (event: DomainEvent, tx: Database) => Promise<void>,
): Promise<ProcessNextPendingEventResult> {
  let claimedId: string | undefined;
  try {
    const eventId = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(outboxEvents)
        .where(and(eq(outboxEvents.eventType, eventType), eq(outboxEvents.dispatched, false)))
        .orderBy(asc(outboxEvents.createdAt))
        .limit(1)
        .for("update", { skipLocked: true });

      if (!row) return null;
      claimedId = row.id;

      await handler(row.payload as DomainEvent, tx);

      await tx.update(outboxEvents).set({ dispatched: true, dispatchedAt: new Date() }).where(eq(outboxEvents.id, row.id));
      return row.id;
    });

    return eventId ? { processed: true, eventId } : { processed: false };
  } catch (error) {
    if (claimedId) {
      await db.execute(sql`UPDATE outbox_events SET attempts = attempts + 1 WHERE id = ${claimedId}`);
    }
    return { processed: false, error };
  }
}
