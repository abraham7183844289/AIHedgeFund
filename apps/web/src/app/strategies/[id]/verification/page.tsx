import { listTradingViewVerifications } from "@/lib/api-client";
import { UploadVerificationForm } from "./upload-verification-form";

/**
 * CLAUDE.md section 27 item 14's narrowed TradingView parity screen (see
 * @arf-os/tradingview's README): one combined upload-and-compute form
 * per verification task, not the spec's multi-step upload wizard.
 */
export default async function VerificationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const verifications = await listTradingViewVerifications(id);

  return (
    <div>
      <h1 className="page-title">TradingView Verification</h1>
      <p>
        <a href={`/strategies/${id}`}>&larr; Back to strategy</a>
      </p>
      <UploadVerificationForm strategyId={id} />

      {verifications.items.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 16 }}>
          No verification tasks yet. Submit one above.
        </div>
      ) : (
        <table className="kv-table" style={{ marginTop: 16 }}>
          <thead>
            <tr>
              <th>Verification</th>
              <th>Status</th>
              <th>Symbol</th>
              <th>Timeframe</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {verifications.items.map((v) => (
              <tr key={v.id}>
                <td>
                  <a href={`/strategies/${id}/verification/${v.id}`}>{v.id.slice(0, 8)}</a>
                </td>
                <td>
                  <span className="badge">{v.status}</span>
                </td>
                <td>{v.symbol}</td>
                <td>{v.timeframe}</td>
                <td>{new Date(v.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
