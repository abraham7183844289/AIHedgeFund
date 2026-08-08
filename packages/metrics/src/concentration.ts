/**
 * Spec section 7.11's "market and venue concentration" / "strategy-family
 * concentration," scoped to a single generic share-by-key calculation
 * reused for both (the caller passes symbols for market concentration,
 * or SDL `strategy.family` values for family concentration -- see
 * apps/api's portfolio routes). Deterministic, no external data.
 */
export interface ConcentrationEntry {
  key: string;
  count: number;
  sharePct: number;
}

export function computeConcentration(keys: string[]): ConcentrationEntry[] {
  if (keys.length === 0) return [];
  const counts = new Map<string, number>();
  for (const key of keys) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count, sharePct: (count / keys.length) * 100 }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
