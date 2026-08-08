import { describe, expect, it } from "vitest";
import {
  COMMITTEE_DECISION_SCHEMA_VERSION,
  CommitteeDecisionSchema,
  exampleCommitteeDecision,
} from "../../src/schemas/committee-decision.js";

describe("CommitteeDecisionSchema", () => {
  it("exports a schemaVersion", () => {
    expect(COMMITTEE_DECISION_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => CommitteeDecisionSchema.parse(exampleCommitteeDecision)).not.toThrow();
  });

  it("rejects an outcome outside the three-way milestone enum", () => {
    const invalid = { ...exampleCommitteeDecision, outcome: "RESEARCH_APPROVE" };
    expect(CommitteeDecisionSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a nested transition with an inconsistent humanOverride/overrideReason pair", () => {
    const invalid = {
      ...exampleCommitteeDecision,
      transition: { ...exampleCommitteeDecision.transition, humanOverride: true },
    };
    expect(CommitteeDecisionSchema.safeParse(invalid).success).toBe(false);
  });
});
