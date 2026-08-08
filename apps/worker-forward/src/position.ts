import { and, asc, desc, eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";

export interface OpenPositionState {
  side: "LONG" | "SHORT";
  quantity: number;
  entryFillPrice: number;
}

/**
 * No pyramiding/netting this phase (@arf-os/paper-engine's README): a
 * deployment has at most one open position at a time. Replays every
 * FILLED paper_order in order -- a LONG/SHORT order opens a position,
 * a FLAT order closes it -- rather than storing position state
 * anywhere, since the full order history is already the source of
 * truth and this phase's signal volume makes replaying it on every
 * signal cheap.
 */
export async function getOpenPosition(db: Database, forwardDeploymentId: string): Promise<OpenPositionState | null> {
  const rows = await db
    .select({
      side: schema.paperOrders.side,
      fillPrice: schema.paperFills.fillPrice,
      fillQuantity: schema.paperFills.fillQuantity,
      createdAt: schema.paperOrders.createdAt,
    })
    .from(schema.paperOrders)
    .innerJoin(schema.paperFills, eq(schema.paperFills.paperOrderId, schema.paperOrders.id))
    .where(and(eq(schema.paperOrders.forwardDeploymentId, forwardDeploymentId), eq(schema.paperOrders.status, "FILLED")))
    .orderBy(asc(schema.paperOrders.createdAt));

  let open: OpenPositionState | null = null;
  for (const row of rows) {
    if (row.side === "FLAT") {
      open = null;
    } else {
      open = { side: row.side as "LONG" | "SHORT", quantity: Number(row.fillQuantity), entryFillPrice: Number(row.fillPrice) };
    }
  }
  return open;
}

/** The deployment's most recent equity point, or its declared starting capital if none exists yet. */
export async function getCurrentEquity(db: Database, forwardDeploymentId: string, initialCapital: number): Promise<number> {
  const [latest] = await db
    .select({ equityValue: schema.forwardEquityPoints.equityValue })
    .from(schema.forwardEquityPoints)
    .where(eq(schema.forwardEquityPoints.forwardDeploymentId, forwardDeploymentId))
    .orderBy(desc(schema.forwardEquityPoints.barTime))
    .limit(1);
  return latest ? Number(latest.equityValue) : initialCapital;
}
