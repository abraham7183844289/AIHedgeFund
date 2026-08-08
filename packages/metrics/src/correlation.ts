import type { EquityPoint } from "./types.js";

/**
 * Spec section 7.11's "return and drawdown correlation," scoped to return
 * correlation only (drawdown correlation is a further, separate
 * calculation deferred alongside the rest of section 7.11's list -- see
 * README). Two backtest runs' equity curves are trade-close-time series
 * with independent, irregular timestamps (equity.ts's own doc comment),
 * not bars on a shared grid -- correlating them requires aligning first.
 *
 * This resamples both curves onto the sorted union of their timestamps
 * within the OVERLAPPING time range only (a step function: equity holds
 * at its last known value between trades), then Pearson-correlates the
 * period-over-period returns of that aligned series. Correlating raw
 * equity levels instead of returns would be spurious -- two unrelated
 * upward-drifting curves correlate near 1 by construction.
 */
export interface CorrelationResult {
  status: "OK" | "INSUFFICIENT_DATA";
  correlation: number | null;
  sampleSize: number;
}

const MIN_ALIGNED_RETURNS = 3;

function valueAtOrBefore(points: EquityPoint[], time: number): number {
  let value = points[0]!.equity;
  for (const point of points) {
    if (point.time.getTime() > time) break;
    value = point.equity;
  }
  return value;
}

function pctChanges(values: number[]): number[] {
  const changes: number[] = [];
  for (let i = 1; i < values.length; i += 1) {
    const previous = values[i - 1]!;
    changes.push(previous === 0 ? 0 : (values[i]! - previous) / previous);
  }
  return changes;
}

function pearson(a: number[], b: number[]): number | null {
  const n = a.length;
  const meanA = a.reduce((sum, v) => sum + v, 0) / n;
  const meanB = b.reduce((sum, v) => sum + v, 0) / n;
  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (let i = 0; i < n; i += 1) {
    const da = a[i]! - meanA;
    const db = b[i]! - meanB;
    covariance += da * db;
    varianceA += da * da;
    varianceB += db * db;
  }
  if (varianceA === 0 || varianceB === 0) return null;
  return covariance / Math.sqrt(varianceA * varianceB);
}

export function computeEquityCorrelation(a: EquityPoint[], b: EquityPoint[]): CorrelationResult {
  if (a.length === 0 || b.length === 0) return { status: "INSUFFICIENT_DATA", correlation: null, sampleSize: 0 };

  const sortedA = [...a].sort((x, y) => x.time.getTime() - y.time.getTime());
  const sortedB = [...b].sort((x, y) => x.time.getTime() - y.time.getTime());

  const overlapStart = Math.max(sortedA[0]!.time.getTime(), sortedB[0]!.time.getTime());
  const overlapEnd = Math.min(sortedA[sortedA.length - 1]!.time.getTime(), sortedB[sortedB.length - 1]!.time.getTime());
  if (overlapStart >= overlapEnd) return { status: "INSUFFICIENT_DATA", correlation: null, sampleSize: 0 };

  const times = [...new Set([...sortedA, ...sortedB].map((p) => p.time.getTime()))]
    .filter((t) => t >= overlapStart && t <= overlapEnd)
    .sort((x, y) => x - y);

  const valuesA = times.map((t) => valueAtOrBefore(sortedA, t));
  const valuesB = times.map((t) => valueAtOrBefore(sortedB, t));
  const returnsA = pctChanges(valuesA);
  const returnsB = pctChanges(valuesB);

  if (returnsA.length < MIN_ALIGNED_RETURNS) {
    return { status: "INSUFFICIENT_DATA", correlation: null, sampleSize: returnsA.length };
  }

  return { status: "OK", correlation: pearson(returnsA, returnsB), sampleSize: returnsA.length };
}
