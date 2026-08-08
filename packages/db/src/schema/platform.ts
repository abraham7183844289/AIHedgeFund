import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, boolean } from "drizzle-orm/pg-core";

/**
 * Not mentioned anywhere in the spec (confirmed zero hits for "outbox");
 * exists to satisfy CLAUDE.md section 9.3's transactional-outbox
 * requirement ("Use an outbox table when a domain event must be emitted
 * reliably after a transaction"). `payload` mirrors Phase 1's
 * DomainEventSchema; `eventType`/`aggregateId` are denormalised out of the
 * JSONB payload purely so a dispatcher can query pending events without
 * parsing JSON.
 */
export const outboxEvents = pgTable("outbox_events", {
  id: uuid("id").primaryKey(),
  eventType: text("event_type").notNull(),
  aggregateId: uuid("aggregate_id").notNull(),
  payload: jsonb("payload").notNull(),
  dispatched: boolean("dispatched").notNull().default(false),
  dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Mirrors @arf-os/contracts' IdempotencyRecordSchema. Not in the spec as a
 * DB entity at all — only the idempotency key-derivation formula is given
 * (section 13.7, for forward signals specifically); this generalises it per
 * CLAUDE.md section 3.6 and the API's Idempotency-Key contract (section
 * 17.5: "Persist the key, actor, request hash, and response reference.
 * Reject key reuse with a different request body.").
 */
export const idempotencyRecords = pgTable("idempotency_records", {
  id: uuid("id").primaryKey(),
  key: text("key").notNull(),
  actorId: text("actor_id").notNull(),
  requestHash: text("request_hash").notNull(),
  responseRef: text("response_ref"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("idempotency_records_key_idx").on(table.key)]);
