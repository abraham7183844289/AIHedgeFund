import { describe, expect, it } from "vitest";
import { WorkflowStateSchema } from "@arf-os/contracts";
import { getTransitionRule } from "../src/policy.js";

const STATES = WorkflowStateSchema.options;
const IN_PROGRESS = STATES.filter((s) => s !== "PAPER_APPROVED" && s !== "REJECTED" && s !== "BLOCKED");

describe("TRANSITION_POLICY shape", () => {
  it("every in-progress state can reach REJECTED and BLOCKED", () => {
    for (const state of IN_PROGRESS) {
      expect(getTransitionRule(state, "REJECTED"), `${state} -> REJECTED`).toBeDefined();
      expect(getTransitionRule(state, "BLOCKED"), `${state} -> BLOCKED`).toBeDefined();
    }
  });

  it("BLOCKED can resume into every in-progress state", () => {
    for (const state of IN_PROGRESS) {
      expect(getTransitionRule("BLOCKED", state), `BLOCKED -> ${state}`).toBeDefined();
    }
  });

  it("REJECTED and PAPER_APPROVED are terminal — no outgoing transitions", () => {
    for (const to of STATES) {
      expect(getTransitionRule("REJECTED", to), `REJECTED -> ${to}`).toBeUndefined();
      expect(getTransitionRule("PAPER_APPROVED", to), `PAPER_APPROVED -> ${to}`).toBeUndefined();
    }
  });

  it("the forward funnel is fully connected end to end", () => {
    const funnel: Array<[string, string]> = [
      ["CAMPAIGN_BACKLOG", "IDEA_RESEARCH"],
      ["IDEA_RESEARCH", "HYPOTHESIS_DRAFT"],
      ["HYPOTHESIS_DRAFT", "PINE_DEVELOPMENT"],
      ["PINE_DEVELOPMENT", "TRADINGVIEW_VERIFICATION"],
      ["TRADINGVIEW_VERIFICATION", "PAPER_APPROVAL_REVIEW"],
      ["PAPER_APPROVAL_REVIEW", "PAPER_APPROVED"],
    ];
    for (const [from, to] of funnel) {
      expect(
        getTransitionRule(from as never, to as never),
        `${from} -> ${to}`,
      ).toBeDefined();
    }
  });

  it("an arbitrary disallowed jump (skipping the funnel) is not in the policy", () => {
    expect(getTransitionRule("CAMPAIGN_BACKLOG", "PAPER_APPROVED")).toBeUndefined();
    expect(getTransitionRule("IDEA_RESEARCH", "PAPER_APPROVED")).toBeUndefined();
  });

  it("PAPER_APPROVAL_REVIEW -> PAPER_APPROVED requires human approval and the parity hard-fail check", () => {
    const rule = getTransitionRule("PAPER_APPROVAL_REVIEW", "PAPER_APPROVED");
    expect(rule?.requiresHumanApproval).toBe(true);
    expect(rule?.hardFailCheck).toBe("parity_not_failed");
    expect(rule?.requiredRole).toBe("STRATEGY_JUDGE");
  });
});
