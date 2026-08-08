import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createDatabase, type Database } from "../../src/client.js";
import { auditEvents } from "../../src/schema/governance.js";
import { getAuditTrailForActor, getAuditTrailForAggregate, writeAuditEvent } from "../../src/audit.js";
import type { Pool } from "pg";

const DATABASE_URL = process.env.DATABASE_URL;

// No afterEach row cleanup here, unlike the other integration test files —
// audit_events is append-only by design (that's what's under test), so
// there is no sanctioned way to remove the rows this file inserts.
describe.skipIf(!DATABASE_URL)("audit log (requires a live DATABASE_URL)", () => {
  let db: Database;
  let pool: Pool;

  beforeAll(() => {
    ({ db, pool } = createDatabase(DATABASE_URL!));
  });

  afterAll(async () => {
    await pool.end();
  });

  it("writeAuditEvent inserts a row and getAuditTrailForAggregate finds it", async () => {
    const aggregateId = crypto.randomUUID();
    const id = await writeAuditEvent(db, {
      actorType: "USER",
      actorId: "user_audit_test",
      action: "campaign.created",
      aggregateType: "campaign",
      aggregateId,
      newStateSummary: { status: "ACTIVE" },
      reason: "initial creation",
      traceId: "trace-audit-1",
    });

    expect(id).toBeTruthy();

    const trail = await getAuditTrailForAggregate(db, "campaign", aggregateId);
    expect(trail).toHaveLength(1);
    expect(trail[0]?.action).toBe("campaign.created");
    expect(trail[0]?.reason).toBe("initial creation");
  });

  it("getAuditTrailForActor returns rows ordered most-recent-first", async () => {
    const actorId = `user_audit_actor_${Date.now()}`;
    const aggregateA = crypto.randomUUID();
    const aggregateB = crypto.randomUUID();

    await writeAuditEvent(db, {
      actorType: "USER",
      actorId,
      action: "campaign.created",
      aggregateType: "campaign",
      aggregateId: aggregateA,
      traceId: "trace-audit-2a",
    });
    await writeAuditEvent(db, {
      actorType: "USER",
      actorId,
      action: "campaign.paused",
      aggregateType: "campaign",
      aggregateId: aggregateB,
      traceId: "trace-audit-2b",
    });

    const trail = await getAuditTrailForActor(db, "USER", actorId);
    expect(trail).toHaveLength(2);
    expect(trail[0]?.action).toBe("campaign.paused");
    expect(trail[1]?.action).toBe("campaign.created");
  });

  it("the database itself rejects UPDATE against audit_events (RULE, not just app convention)", async () => {
    const aggregateId = crypto.randomUUID();
    const id = await writeAuditEvent(db, {
      actorType: "SYSTEM",
      actorId: "system",
      action: "state.transition",
      aggregateType: "strategy_version",
      aggregateId,
      reason: "original reason",
      traceId: "trace-audit-3",
    });

    await db.execute(sql`UPDATE audit_events SET reason = 'tampered' WHERE id = ${id}`);

    const [row] = await db.select().from(auditEvents).where(eq(auditEvents.id, id));
    expect(row?.reason).toBe("original reason");
  });

  it("the database itself rejects DELETE against audit_events (RULE, not just app convention)", async () => {
    const aggregateId = crypto.randomUUID();
    const id = await writeAuditEvent(db, {
      actorType: "SYSTEM",
      actorId: "system",
      action: "state.transition",
      aggregateType: "strategy_version",
      aggregateId,
      traceId: "trace-audit-4",
    });

    await db.execute(sql`DELETE FROM audit_events WHERE id = ${id}`);

    const [row] = await db.select().from(auditEvents).where(eq(auditEvents.id, id));
    expect(row).toBeDefined();
  });
});
