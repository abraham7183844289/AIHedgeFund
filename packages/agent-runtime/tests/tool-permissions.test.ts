import { describe, expect, it } from "vitest";
import { AgentRoleSchema } from "@arf-os/contracts";
import { TOOL_PERMISSIONS, isToolAllowed } from "../src/tool-permissions.js";

describe("TOOL_PERMISSIONS", () => {
  it("every AgentRole has a non-empty allowlist", () => {
    for (const role of AgentRoleSchema.options) {
      expect(TOOL_PERMISSIONS[role].length, `${role} should have at least one allowed tool`).toBeGreaterThan(0);
    }
  });

  it("does not give any role arbitrary shell/database/network access (CLAUDE.md 11.4)", () => {
    const forbidden = ["shell", "database", "arbitrary_network"];
    for (const role of AgentRoleSchema.options) {
      for (const tool of TOOL_PERMISSIONS[role]) {
        expect(forbidden, `${role} should not have raw "${tool}"`).not.toContain(tool);
      }
    }
  });

  it("isToolAllowed matches the allowlist exactly", () => {
    expect(isToolAllowed("PINE_ENGINEER", "pine_compiler_runner")).toBe(true);
    expect(isToolAllowed("PINE_ENGINEER", "web_research_sources")).toBe(false);
    expect(isToolAllowed("IDEA_SCOUT", "web_research_sources")).toBe(true);
  });
});
