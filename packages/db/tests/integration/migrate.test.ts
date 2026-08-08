import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabase, type Database } from "../../src/client.js";
import type { Pool } from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("migrate (requires a live DATABASE_URL)", () => {
  let db: Database;
  let pool: Pool;

  beforeAll(async () => {
    ({ db, pool } = createDatabase(DATABASE_URL!));
    await migrate(db, { migrationsFolder: path.join(__dirname, "../../migrations") });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("applies cleanly and creates all 23 milestone tables", async () => {
    const result = await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    const tableNames = new Set(result.rows.map((row) => row.table_name as string));

    const expected = [
      "organisations",
      "users",
      "memberships",
      "campaigns",
      "research_tasks",
      "strategies",
      "strategy_versions",
      "strategy_lineage",
      "strategy_definitions",
      "pine_revisions",
      "backtest_runs",
      "trades",
      "equity_points",
      "drawdown_points",
      "metric_snapshots",
      "parity_reports",
      "artefacts",
      "tradingview_verifications",
      "report_uploads",
      "committee_decisions",
      "audit_events",
      "outbox_events",
      "idempotency_records",
    ];

    for (const table of expected) {
      expect(tableNames.has(table), `expected table ${table} to exist`).toBe(true);
    }
  });

  it("is idempotent — re-running migrate() on an already-migrated DB is a no-op", async () => {
    await expect(
      migrate(db, { migrationsFolder: path.join(__dirname, "../../migrations") }),
    ).resolves.not.toThrow();
  });
});
