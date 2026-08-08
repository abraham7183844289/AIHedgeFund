"use server";

import { createPromptVersion, markPromptVersionAsChallenger, submitPracticeRun, decidePromptPromotion } from "@/lib/api-client";

export async function createPromptVersionAction(role: string, params: { semanticVersion: string; promptText: string }) {
  return createPromptVersion({ role, ...params });
}

export async function markPromptVersionAsChallengerAction(id: string) {
  return markPromptVersionAsChallenger(id);
}

export async function submitPracticeRunAction(benchmarkTaskId: string, params: { promptVersionId: string; candidateOutput: unknown }, idempotencyKey: string) {
  return submitPracticeRun(benchmarkTaskId, params, idempotencyKey);
}

export async function decidePromptPromotionAction(challengerPromptVersionId: string, decision: "PROMOTED" | "REJECTED", idempotencyKey: string) {
  return decidePromptPromotion({ challengerPromptVersionId, decision }, idempotencyKey);
}
