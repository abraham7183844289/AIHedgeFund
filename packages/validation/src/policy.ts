/**
 * CLAUDE.md section 3.7: "Prompts may guide agent behaviour, but
 * promotion gates... live in deterministic application code." This is
 * that code -- a plain, versioned data structure, never inferred from a
 * model. Spec section 12.6: "Thresholds are policy-driven, not
 * hard-coded" -- multiple named policies can coexist; only one is
 * implemented here (the spec's own "default discovery profile"
 * example), matching this phase's scope.
 */
export interface EvidenceThresholds {
  policyVersion: string;
  minClosedTrades: number;
  maxDrawdownPct: number;
  maxSingleTradeProfitShare: number;
  minProfitFactor: number;
}

export const DEFAULT_DISCOVERY_POLICY: EvidenceThresholds = {
  policyVersion: "default-discovery-v1",
  minClosedTrades: 100,
  maxDrawdownPct: 0.3,
  maxSingleTradeProfitShare: 0.25,
  minProfitFactor: 1.1,
};
