"use server";

import { createPortfolioSnapshot } from "@/lib/api-client";

export async function createPortfolioSnapshotAction(params: { name: string; strategyVersionIds: string[] }, idempotencyKey: string) {
  return createPortfolioSnapshot(params, idempotencyKey);
}
