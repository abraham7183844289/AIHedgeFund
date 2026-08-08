import type { DeploymentManifest, IncomingSignal } from "./types.js";

export type ManifestValidationResult = { status: "ACCEPTED" } | { status: "REJECTED"; reason: string };

/**
 * Spec section 11.10: "The webhook must not trust symbol, version, or
 * quantity blindly. It validates them against the deployment manifest."
 * CLAUDE.md section 13.6 lists this among the webhook's synchronous
 * checks, so `apps/api`'s webhook route calls this before even
 * enqueueing the signal -- a manifest mismatch never reaches
 * apps/worker-forward at all.
 */
export function validateSignalAgainstManifest(signal: IncomingSignal, manifest: DeploymentManifest): ManifestValidationResult {
  if (signal.strategyVersionId !== manifest.strategyVersionId) {
    return { status: "REJECTED", reason: `strategy version mismatch: signal=${signal.strategyVersionId} manifest=${manifest.strategyVersionId}` };
  }
  if (signal.symbol !== manifest.symbol) {
    return { status: "REJECTED", reason: `symbol mismatch: signal=${signal.symbol} manifest=${manifest.symbol}` };
  }
  if (signal.timeframe !== manifest.timeframe) {
    return { status: "REJECTED", reason: `timeframe mismatch: signal=${signal.timeframe} manifest=${manifest.timeframe}` };
  }
  return { status: "ACCEPTED" };
}
