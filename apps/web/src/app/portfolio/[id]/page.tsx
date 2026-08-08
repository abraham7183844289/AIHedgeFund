import { notFound } from "next/navigation";
import { ApiError, getPortfolioSnapshotDetail } from "@/lib/api-client";

export default async function PortfolioSnapshotDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { snapshot } = await getPortfolioSnapshotDetail(id).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });

  return (
    <div>
      <p>
        <a href="/portfolio">&larr; Back to Portfolio Research</a>
      </p>
      <div className="detail-header">
        <h1 className="detail-header__title">{snapshot.name}</h1>
      </div>
      <p>{snapshot.strategyVersionIds.length} strategy versions, generated {new Date(snapshot.createdAt).toLocaleString()}.</p>

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 16 }}>
        Return correlation
      </h2>
      {snapshot.correlationMatrix.length === 0 ? (
        <div className="empty-state">No pairs to compare.</div>
      ) : (
        <table className="kv-table">
          <thead>
            <tr>
              <th>Strategy A</th>
              <th>Strategy B</th>
              <th>Correlation</th>
              <th>Sample size</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.correlationMatrix.map((entry, i) => (
              <tr key={i}>
                <td>{entry.a.slice(0, 8)}</td>
                <td>{entry.b.slice(0, 8)}</td>
                <td>
                  {entry.status === "INSUFFICIENT_DATA" ? (
                    <span className="badge">INSUFFICIENT DATA</span>
                  ) : entry.correlation === null ? (
                    "—"
                  ) : (
                    entry.correlation.toFixed(4)
                  )}
                </td>
                <td>{entry.sampleSize}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Symbol concentration
      </h2>
      {snapshot.symbolConcentration.length === 0 ? (
        <div className="empty-state">No symbol data.</div>
      ) : (
        <table className="kv-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Count</th>
              <th>Share</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.symbolConcentration.map((entry) => (
              <tr key={entry.key}>
                <td>{entry.key}</td>
                <td>{entry.count}</td>
                <td>{entry.sharePct.toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
