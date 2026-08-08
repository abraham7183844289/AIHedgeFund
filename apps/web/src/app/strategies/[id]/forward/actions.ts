"use server";

import { createForwardDeployment, pauseForwardDeployment, completeForwardDeployment } from "@/lib/api-client";

/**
 * Server Actions, not client-side fetches -- same reasoning as every
 * other actions.ts in this app: api-client.ts's dev-mode credentials
 * are server-only env vars.
 */
export async function createForwardDeploymentAction(
  strategyId: string,
  params: { quantityModel: "fixed" | "cash" | "percent_of_equity"; quantityValue: number; initialCapital: number },
  idempotencyKey: string,
) {
  return createForwardDeployment(strategyId, params, idempotencyKey);
}

export async function pauseForwardDeploymentAction(id: string) {
  return pauseForwardDeployment(id);
}

export async function completeForwardDeploymentAction(id: string) {
  return completeForwardDeployment(id);
}
