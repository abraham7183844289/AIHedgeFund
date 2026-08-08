import { listForwardDeployments } from "@/lib/api-client";
import { CreateDeploymentForm } from "./create-deployment-form";

/**
 * CLAUDE.md section 27 item 15's Forward Test Monitor, narrowed to spec
 * section 15.9's deployment header + a list, not the full multi-chart/
 * drift-comparison screen -- same "Summary panel only" pattern already
 * used for the Validation Lab.
 */
export default async function ForwardTestMonitorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const deployments = await listForwardDeployments(id);

  return (
    <div>
      <h1 className="page-title">Forward Test Monitor</h1>
      <p>
        <a href={`/strategies/${id}`}>&larr; Back to strategy</a>
      </p>
      <CreateDeploymentForm strategyId={id} />

      {deployments.items.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 16 }}>
          No forward deployments yet. Create one above (requires the strategy version to have reached PAPER_APPROVED).
        </div>
      ) : (
        <table className="kv-table" style={{ marginTop: 16 }}>
          <thead>
            <tr>
              <th>Deployment</th>
              <th>Status</th>
              <th>Symbol</th>
              <th>Timeframe</th>
              <th>Started</th>
            </tr>
          </thead>
          <tbody>
            {deployments.items.map((d) => (
              <tr key={d.id}>
                <td>
                  <a href={`/strategies/${id}/forward/${d.id}`}>{d.id.slice(0, 8)}</a>
                </td>
                <td>
                  <span className="badge">{d.status}</span>
                </td>
                <td>{d.symbol}</td>
                <td>{d.timeframe}</td>
                <td>{d.startedAt ? new Date(d.startedAt).toLocaleString() : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
