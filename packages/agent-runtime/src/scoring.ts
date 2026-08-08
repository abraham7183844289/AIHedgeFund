/**
 * Spec section 10.4 lists eleven scoring dimensions (schema validity,
 * factual accuracy, reproducibility, defect detection, false-positive
 * rate, false-negative rate, calibration, cost, latency, policy
 * compliance, human-review score). No live model provider exists yet
 * (see fixture-provider.ts's doc comment), so cost/latency/policy
 * compliance/human-review aren't measurable from a submitted candidate
 * output alone. This implements the one dimension that IS honestly
 * computable without a live provider or a human reviewer: field-level
 * agreement between a candidate output and a benchmark task's hidden
 * expected output -- a deterministic proxy for "factual accuracy" /
 * "schema validity" scoped to what this milestone can actually check.
 */
export interface ScoreResult {
  score: number;
  matchedFields: string[];
  mismatchedFields: string[];
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((value, index) => deepEqual(value, b[index]));
  }
  const aKeys = Object.keys(a as Record<string, unknown>);
  const bKeys = Object.keys(b as Record<string, unknown>);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * When `expectedOutput` is a JSON object, scores per top-level key (the
 * fraction of expected keys the candidate matched exactly) -- this is what
 * `matchedFields`/`mismatchedFields` report. When it isn't an object (a
 * bare string/number/array benchmark), falls back to whole-value equality.
 */
export function scoreCandidateOutput(candidateOutput: unknown, expectedOutput: unknown): ScoreResult {
  if (!isPlainObject(expectedOutput)) {
    const matches = deepEqual(candidateOutput, expectedOutput);
    return matches ? { score: 1, matchedFields: ["value"], mismatchedFields: [] } : { score: 0, matchedFields: [], mismatchedFields: ["value"] };
  }

  const expectedKeys = Object.keys(expectedOutput);
  if (expectedKeys.length === 0) {
    return { score: 1, matchedFields: [], mismatchedFields: [] };
  }

  const candidate = isPlainObject(candidateOutput) ? candidateOutput : {};
  const matchedFields: string[] = [];
  const mismatchedFields: string[] = [];
  for (const key of expectedKeys) {
    if (deepEqual(candidate[key], expectedOutput[key])) {
      matchedFields.push(key);
    } else {
      mismatchedFields.push(key);
    }
  }

  return { score: matchedFields.length / expectedKeys.length, matchedFields, mismatchedFields };
}
