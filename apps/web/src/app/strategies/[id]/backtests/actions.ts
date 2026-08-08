"use server";

import { triggerBacktestRun } from "@/lib/api-client";

/**
 * A Server Action, not a client-side fetch. api-client.ts's dev-mode
 * credentials (ARF_DEV_USER_TOKEN/ARF_DEV_ORGANISATION_ID) are
 * deliberately NOT NEXT_PUBLIC_-prefixed -- they're server-only env
 * vars, same as a real session token would be, so they're never bundled
 * into client-side JavaScript. A Client Component (RunBacktestButton)
 * can still trigger this: Next.js calls it as an RPC to the server,
 * where these env vars are actually available.
 */
export async function runBacktestAction(strategyId: string, idempotencyKey: string) {
  return triggerBacktestRun(strategyId, {}, idempotencyKey);
}
