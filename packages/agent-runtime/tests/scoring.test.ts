import { describe, expect, it } from "vitest";
import { scoreCandidateOutput } from "../src/scoring.js";

describe("scoreCandidateOutput", () => {
  it("scores 1 with every key matched when the candidate exactly matches the expected object", () => {
    const result = scoreCandidateOutput({ a: 1, b: "x" }, { a: 1, b: "x" });
    expect(result.score).toBe(1);
    expect(result.matchedFields.sort()).toEqual(["a", "b"]);
    expect(result.mismatchedFields).toEqual([]);
  });

  it("scores the fraction of matched keys on a partial match", () => {
    const result = scoreCandidateOutput({ a: 1, b: "wrong" }, { a: 1, b: "x", c: true });
    expect(result.score).toBeCloseTo(1 / 3);
    expect(result.matchedFields).toEqual(["a"]);
    expect(result.mismatchedFields.sort()).toEqual(["b", "c"]);
  });

  it("scores 0 when nothing matches", () => {
    const result = scoreCandidateOutput({ a: 2 }, { a: 1 });
    expect(result.score).toBe(0);
    expect(result.mismatchedFields).toEqual(["a"]);
  });

  it("treats a missing candidate key as a mismatch, not a crash", () => {
    const result = scoreCandidateOutput({}, { a: 1 });
    expect(result.score).toBe(0);
    expect(result.mismatchedFields).toEqual(["a"]);
  });

  it("scores 1 with no fields when expectedOutput is an empty object", () => {
    const result = scoreCandidateOutput({ a: 1 }, {});
    expect(result.score).toBe(1);
    expect(result.matchedFields).toEqual([]);
    expect(result.mismatchedFields).toEqual([]);
  });

  it("falls back to whole-value equality when expectedOutput is not a plain object", () => {
    expect(scoreCandidateOutput("yes", "yes").score).toBe(1);
    expect(scoreCandidateOutput("yes", "no").score).toBe(0);
    expect(scoreCandidateOutput([1, 2], [1, 2]).score).toBe(1);
  });

  it("compares nested objects and arrays by deep equality, not reference", () => {
    const result = scoreCandidateOutput({ nested: { x: [1, 2] } }, { nested: { x: [1, 2] } });
    expect(result.score).toBe(1);
  });
});
