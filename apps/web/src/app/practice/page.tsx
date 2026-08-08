/**
 * CLAUDE.md section 27 item 16's Practice Arena, entered by role (spec
 * section 15.2's top-level nav lists "Practice Arena" separately from any
 * one strategy) -- this app has no @arf-os/contracts dependency (section
 * 18.5: web talks to apps/api only), so the eleven AgentRole values are a
 * plain UI-local constant, not imported from the backend package.
 */
const AGENT_ROLES = [
  "CHIEF_RESEARCH_ORCHESTRATOR",
  "IDEA_SCOUT",
  "INDICATOR_RESEARCHER",
  "STRATEGY_ARCHITECT",
  "PINE_ENGINEER",
  "BACKTEST_ENGINEER",
  "ROBUSTNESS_VALIDATOR",
  "FORWARD_TEST_OPERATOR",
  "STRATEGY_JUDGE",
  "DATA_INTEGRITY_ANALYST",
  "PORTFOLIO_RESEARCHER",
] as const;

export default function PracticeArenaPage() {
  return (
    <div>
      <h1 className="page-title">Practice Arena</h1>
      <p>Agents improve by practising on benchmark tasks, not on production work (spec section 10.1). Pick a role to see its benchmark suites, prompt versions, and scorecard.</p>
      <table className="kv-table" style={{ marginTop: 16 }}>
        <tbody>
          {AGENT_ROLES.map((role) => (
            <tr key={role}>
              <td>
                <a href={`/practice/${role}`}>{role}</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
