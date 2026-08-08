import { notFound } from "next/navigation";
import { ApiError, getBacktestRunDetail } from "@/lib/api-client";
import { EquityChart } from "./equity-chart";

/** Spec section 15.7's trade table columns, on the subset this phase's ClosedTrade/trades row actually carries (MAE/MFE and entry/exit reason aren't computed by @arf-os/backtest-sdk's ReferenceRunner yet). */
export default async function BacktestRunDetailPage({ params }: { params: Promise<{ id: string; runId: string }> }) {
  const { id, runId } = await params;
  const detail = await getBacktestRunDetail(runId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const { run, trades, equityPoints, drawdownPoints, metrics } = detail;

  return (
    <div>
      <p>
        <a href={`/strategies/${id}/backtests`}>&larr; Back to Backtest Lab</a>
      </p>
      <div className="detail-header">
        <h1 className="detail-header__title">Run {run.id.slice(0, 8)}</h1>
        <span className="badge">{run.status}</span>
      </div>

      {run.status !== "SUCCEEDED" ? (
        <div className="error-state">This run did not succeed{run.errorCode ? `: ${run.errorCode}` : "."}</div>
      ) : (
        <>
          <EquityChart equityPoints={equityPoints} drawdownPoints={drawdownPoints} />

          <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
            Metrics
          </h2>
          {metrics.length === 0 ? (
            <div className="empty-state">No metrics computed for this run.</div>
          ) : (
            <table className="kv-table">
              <tbody>
                {metrics.map((metric) => (
                  <tr key={metric.metricName}>
                    <th>{metric.metricName}</th>
                    <td>
                      {Number(metric.value).toFixed(4)} {metric.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
            Trades
          </h2>
          {trades.length === 0 ? (
            <div className="empty-state">No closed trades on this run.</div>
          ) : (
            <table className="kv-table">
              <thead>
                <tr>
                  <th>Direction</th>
                  <th>Entry</th>
                  <th>Exit</th>
                  <th>Entry price</th>
                  <th>Exit price</th>
                  <th>Net P&amp;L</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((trade) => (
                  <tr key={trade.id}>
                    <td>{trade.direction}</td>
                    <td>{new Date(trade.entryTime).toLocaleString()}</td>
                    <td>{trade.exitTime ? new Date(trade.exitTime).toLocaleString() : "—"}</td>
                    <td>{Number(trade.entryPrice).toFixed(2)}</td>
                    <td>{trade.exitPrice ? Number(trade.exitPrice).toFixed(2) : "—"}</td>
                    <td>{trade.netPnl ? Number(trade.netPnl).toFixed(2) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
