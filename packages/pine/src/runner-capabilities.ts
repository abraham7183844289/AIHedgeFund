/**
 * CLAUDE.md section 12's "Runner capability matrix." Deliberately minimal:
 * packages/backtest-sdk (which owns the actual BacktestRunner interface,
 * CLAUDE.md section 13) is a later phase, so this only defines the shape a
 * runner declares and one entry for the runner this milestone actually
 * uses -- human-assisted TradingView verification, CLAUDE.md section 3.8
 * ("The MVP supports human-assisted TradingView verification... Do not
 * build the platform around... unattended browser automation").
 */
export interface RunnerCapabilities {
  runnerName: string;
  runnerVersion: string;
  supportsAutomatedCompile: boolean;
  supportsAutomatedRun: boolean;
  supportsHigherTimeframeRequests: boolean;
  supportsSessionFilters: boolean;
  maxRequestSecurityCalls: number | null;
  reportIngestionOnly: boolean;
}

export const TRADINGVIEW_RUNNER_CAPABILITIES: RunnerCapabilities = {
  runnerName: "tradingview-manual",
  runnerVersion: "1.0.0",
  supportsAutomatedCompile: false,
  supportsAutomatedRun: false,
  supportsHigherTimeframeRequests: true,
  supportsSessionFilters: true,
  maxRequestSecurityCalls: 40,
  reportIngestionOnly: true,
};
