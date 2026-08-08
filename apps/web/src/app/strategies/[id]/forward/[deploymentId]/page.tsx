import { notFound } from "next/navigation";
import { ApiError, getForwardDeploymentDetail, getForwardDeploymentHealth, getForwardDeploymentEquity } from "@/lib/api-client";
import { DeploymentActions } from "./deployment-actions";

/** Spec section 15.9's deployment header fields, on the subset this build actually tracks (see apps/worker-forward's README for what's deferred). */
export default async function ForwardDeploymentDetailPage({ params }: { params: Promise<{ id: string; deploymentId: string }> }) {
  const { id, deploymentId } = await params;
  const { deployment } = await getForwardDeploymentDetail(deploymentId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const [health, equity] = await Promise.all([getForwardDeploymentHealth(deploymentId), getForwardDeploymentEquity(deploymentId)]);
  const latestEquity = equity.items.at(-1);

  return (
    <div>
      <p>
        <a href={`/strategies/${id}/forward`}>&larr; Back to Forward Test Monitor</a>
      </p>
      <div className="detail-header">
        <h1 className="detail-header__title">Deployment {deployment.id.slice(0, 8)}</h1>
        <span className="badge">{deployment.status}</span>
        <span className="badge">{health.healthStatus}</span>
      </div>

      <DeploymentActions deploymentId={deployment.id} status={deployment.status} />

      <table className="kv-table" style={{ marginTop: 16 }}>
        <tbody>
          <tr>
            <th>Symbol</th>
            <td>{deployment.symbol}</td>
          </tr>
          <tr>
            <th>Timeframe</th>
            <td>{deployment.timeframe}</td>
          </tr>
          <tr>
            <th>Webhook token</th>
            <td>{deployment.webhookToken}</td>
          </tr>
          <tr>
            <th>Quantity model</th>
            <td>
              {deployment.quantityModel} ({deployment.quantityValue})
            </td>
          </tr>
          <tr>
            <th>Initial capital</th>
            <td>{Number(deployment.initialCapital).toFixed(2)}</td>
          </tr>
          <tr>
            <th>Current paper equity</th>
            <td>{latestEquity ? Number(latestEquity.equityValue).toFixed(2) : "No fills yet — " + Number(deployment.initialCapital).toFixed(2)}</td>
          </tr>
          <tr>
            <th>Started</th>
            <td>{deployment.startedAt ? new Date(deployment.startedAt).toLocaleString() : "—"}</td>
          </tr>
          <tr>
            <th>Last heartbeat</th>
            <td>{health.lastHeartbeatAt ? new Date(health.lastHeartbeatAt).toLocaleString() : "No signals processed yet"}</td>
          </tr>
          <tr>
            <th>Last signal</th>
            <td>{health.lastSignalAt ? new Date(health.lastSignalAt).toLocaleString() : "—"}</td>
          </tr>
        </tbody>
      </table>

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Paper equity
      </h2>
      {equity.items.length === 0 ? (
        <div className="empty-state">No equity points yet — no signals have been processed for this deployment.</div>
      ) : (
        <table className="kv-table">
          <thead>
            <tr>
              <th>Bar time</th>
              <th>Equity</th>
            </tr>
          </thead>
          <tbody>
            {equity.items.map((point, i) => (
              <tr key={i}>
                <td>{new Date(point.barTime).toLocaleString()}</td>
                <td>{Number(point.equityValue).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
