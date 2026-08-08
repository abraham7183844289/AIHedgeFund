import { listBacktestRuns } from "@/lib/api-client";
import { RunBacktestButton } from "./run-backtest-button";

/**
 * CLAUDE.md section 27 item 12's narrowed Backtest Lab (see
 * @arf-os/backtest-sdk's README): a single strategy's list of runs
 * against the deterministic fixture dataset, not the full spec section
 * 15.7 run matrix (symbols x timeframes x segments x parameter sets x
 * cost scenarios x runner types) -- that needs real multi-run campaigns
 * and a real market data source, neither of which exist yet.
 */
export default async function BacktestLabPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runs = await listBacktestRuns(id);

  return (
    <div>
      <h1 className="page-title">Backtest Lab</h1>
      <p>
        <a href={`/strategies/${id}`}>&larr; Back to strategy</a>
      </p>
      <RunBacktestButton strategyId={id} />

      {runs.items.length === 0 ? (
        <div className="empty-state">No backtest runs yet. Run one above.</div>
      ) : (
        <table className="kv-table" style={{ marginTop: 16 }}>
          <thead>
            <tr>
              <th>Run</th>
              <th>Status</th>
              <th>Runner</th>
              <th>Parameters</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {runs.items.map((run) => (
              <tr key={run.id}>
                <td>
                  <a href={`/strategies/${id}/backtests/${run.id}`}>{run.id.slice(0, 8)}</a>
                </td>
                <td>
                  <span className="badge">{run.status}</span>
                </td>
                <td>
                  {run.runnerType} {run.runnerVersion}
                </td>
                <td>{run.parameterSetId}</td>
                <td>{new Date(run.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
