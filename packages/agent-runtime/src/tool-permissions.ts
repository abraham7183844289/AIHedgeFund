import type { AgentRole } from "@arf-os/contracts";

/**
 * CLAUDE.md section 11.4: "Each role has a tool allowlist... Do not give
 * every agent arbitrary shell, database, and network access." The section
 * gives concrete examples for 7 of the 11 AgentRole values (Idea Scout,
 * Indicator Researcher, Pine Engineer, Backtest Engineer, Validator,
 * Forward Operator, Judge) verbatim; the remaining 4
 * (CHIEF_RESEARCH_ORCHESTRATOR, STRATEGY_ARCHITECT, DATA_INTEGRITY_ANALYST,
 * PORTFOLIO_RESEARCHER) are designed from each lane's responsibilities
 * described in spec section 7, not spec-literal.
 */
export const TOOL_PERMISSIONS: Record<AgentRole, readonly string[]> = {
  CHIEF_RESEARCH_ORCHESTRATOR: ["campaign_read", "campaign_write", "task_assign", "budget_read"],
  IDEA_SCOUT: ["web_research_sources", "internal_knowledge_search"],
  INDICATOR_RESEARCHER: ["source_code_inspection", "pine_docs", "internal_indicator_library"],
  STRATEGY_ARCHITECT: ["internal_indicator_library", "sdl_validator"],
  PINE_ENGINEER: ["repository", "pine_compiler_runner", "test_runner"],
  BACKTEST_ENGINEER: ["backtest_runner", "datasets", "report_ingestion"],
  ROBUSTNESS_VALIDATOR: ["evidence_read_only", "analytics"],
  FORWARD_TEST_OPERATOR: ["deployment_configuration", "paper_engine"],
  STRATEGY_JUDGE: ["evidence_read_only", "decision_command"],
  DATA_INTEGRITY_ANALYST: ["dataset_read_write", "symbol_venue_mapping"],
  PORTFOLIO_RESEARCHER: ["evidence_read_only", "portfolio_analytics"],
};

export function isToolAllowed(role: AgentRole, tool: string): boolean {
  return TOOL_PERMISSIONS[role].includes(tool);
}
