import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDatabase, outboxEvents, type Database } from "@arf-os/db";
import { publishDomainEvent, processNextPendingEvent } from "../../src/outbox.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("packages/event-bus outbox (requires a live DATABASE_URL)", () => {
  let db: Database;
  const eventIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (eventIdsToClean.length > 0) {
      const id = eventIdsToClean.pop()!;
      await db.delete(outboxEvents).where(eq(outboxEvents.id, id));
    }
  });

  function samplePublishInput(overrides: Partial<Parameters<typeof publishDomainEvent>[1]> = {}) {
    return {
      eventType: "forward_signal.received",
      eventTypeVersion: "1.0.0",
      aggregateId: crypto.randomUUID(),
      aggregateVersion: 1,
      correlationId: crypto.randomUUID(),
      actor: { type: "SYSTEM" as const, id: "webhook" },
      payload: { hello: "world" },
      traceId: `trace-${crypto.randomUUID()}`,
      ...overrides,
    };
  }

  it("publishDomainEvent inserts a validated outbox row with the denormalised event_type/aggregate_id", async () => {
    const input = samplePublishInput();
    const { id } = await publishDomainEvent(db, input);
    eventIdsToClean.push(id);

    const [row] = await db.select().from(outboxEvents).where(eq(outboxEvents.id, id));
    expect(row?.eventType).toBe(input.eventType);
    expect(row?.aggregateId).toBe(input.aggregateId);
    expect(row?.dispatched).toBe(false);
    expect((row?.payload as { correlationId: string }).correlationId).toBe(input.correlationId);
  });

  it("processNextPendingEvent claims the oldest pending event, runs the handler, and marks it dispatched", async () => {
    const { id } = await publishDomainEvent(db, samplePublishInput({ payload: { order: 1 } }));
    eventIdsToClean.push(id);

    const seen: unknown[] = [];
    const result = await processNextPendingEvent(db, "forward_signal.received", async (event) => {
      seen.push(event.payload);
    });

    expect(result.processed).toBe(true);
    expect(result.eventId).toBe(id);
    expect(seen).toEqual([{ order: 1 }]);

    const [row] = await db.select().from(outboxEvents).where(eq(outboxEvents.id, id));
    expect(row?.dispatched).toBe(true);
    expect(row?.dispatchedAt).not.toBeNull();
  });

  it("returns processed:false when no pending event of that type exists", async () => {
    const result = await processNextPendingEvent(db, "no_such_event_type_in_this_test", async () => {});
    expect(result.processed).toBe(false);
    expect(result.eventId).toBeUndefined();
  });

  it("rolls back and increments attempts when the handler throws, leaving the row claimable again", async () => {
    const { id } = await publishDomainEvent(db, samplePublishInput());
    eventIdsToClean.push(id);

    const failing = await processNextPendingEvent(db, "forward_signal.received", async () => {
      throw new Error("simulated handler failure");
    });
    expect(failing.processed).toBe(false);
    expect(failing.error).toBeInstanceOf(Error);

    const [afterFailure] = await db.select().from(outboxEvents).where(eq(outboxEvents.id, id));
    expect(afterFailure?.dispatched).toBe(false);
    expect(afterFailure?.attempts).toBe(1);

    const retried = await processNextPendingEvent(db, "forward_signal.received", async () => {});
    expect(retried.processed).toBe(true);
    expect(retried.eventId).toBe(id);
  });

  it("only claims events of the requested eventType", async () => {
    const { id: otherTypeId } = await publishDomainEvent(db, samplePublishInput({ eventType: "backtest.completed" }));
    eventIdsToClean.push(otherTypeId);

    const result = await processNextPendingEvent(db, "forward_signal.received", async () => {});
    expect(result.processed).toBe(false);

    const [row] = await db.select().from(outboxEvents).where(eq(outboxEvents.id, otherTypeId));
    expect(row?.dispatched).toBe(false);
  });
});
