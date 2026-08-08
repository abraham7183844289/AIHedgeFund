"use server";

import { requestTradingViewVerification } from "@/lib/api-client";

/**
 * A Server Action, not a client-side fetch -- same reasoning as
 * ../backtests/actions.ts and ../validation/actions.ts: api-client.ts's
 * dev-mode credentials are server-only env vars, never bundled into
 * client-side JavaScript.
 */
export async function requestVerificationAction(
  strategyId: string,
  params: { performanceSummaryCsv: string; listOfTradesCsv: string },
  idempotencyKey: string,
) {
  return requestTradingViewVerification(strategyId, params, idempotencyKey);
}
