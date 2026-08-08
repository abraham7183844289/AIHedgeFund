"use server";

import { requestValidationReport } from "@/lib/api-client";

/**
 * A Server Action, not a client-side fetch -- same reasoning as
 * ../backtests/actions.ts: api-client.ts's dev-mode credentials are
 * server-only env vars, never bundled into client-side JavaScript.
 */
export async function requestValidationAction(strategyId: string, idempotencyKey: string) {
  return requestValidationReport(strategyId, idempotencyKey);
}
