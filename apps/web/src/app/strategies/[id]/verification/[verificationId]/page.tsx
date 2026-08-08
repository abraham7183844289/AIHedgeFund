import { notFound } from "next/navigation";
import { ApiError, getTradingViewVerificationDetail } from "@/lib/api-client";

/**
 * Spec section 13.4's comparison list, on the subset @arf-os/tradingview's
 * computeParity actually verifies this phase (see that package's README
 * "Parity scope"): closed-trade count and per-trade direction/price/
 * quantity/net P&L. Commission, max drawdown, and total return show a
 * local value with an explicit "not verified" state on the reported
 * side, rather than a blank cell that could be misread as "matched."
 */
export default async function VerificationDetailPage({ params }: { params: Promise<{ id: string; verificationId: string }> }) {
  const { id, verificationId } = await params;
  const detail = await getTradingViewVerificationDetail(verificationId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const { verification, reportUploads, parityReports } = detail;
  const parity = parityReports[0] ?? null;

  const notVerified = (value: string | number | null) => (value === null ? <em>not verified</em> : value);

  return (
    <div>
      <p>
        <a href={`/strategies/${id}/verification`}>&larr; Back to TradingView Verification</a>
      </p>
      <div className="detail-header">
        <h1 className="detail-header__title">Verification {verification.id.slice(0, 8)}</h1>
        <span className="badge">{verification.status}</span>
      </div>

      <table className="kv-table">
        <tbody>
          <tr>
            <th>Symbol</th>
            <td>{verification.symbol}</td>
          </tr>
          <tr>
            <th>Timeframe</th>
            <td>{verification.timeframe}</td>
          </tr>
          <tr>
            <th>Pine hash</th>
            <td>{verification.pineHash}</td>
          </tr>
          <tr>
            <th>Created</th>
            <td>{new Date(verification.createdAt).toLocaleString()}</td>
          </tr>
        </tbody>
      </table>

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Report uploads
      </h2>
      <table className="kv-table">
        <thead>
          <tr>
            <th>File type</th>
            <th>Parse status</th>
            <th>Warnings</th>
          </tr>
        </thead>
        <tbody>
          {reportUploads.map((upload) => (
            <tr key={upload.id}>
              <td>{upload.fileType}</td>
              <td>
                <span className="badge">{upload.parseStatus}</span>
              </td>
              <td>{upload.parseWarnings.length > 0 ? upload.parseWarnings.join("; ") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Parity comparison
      </h2>
      {!parity ? (
        <div className="empty-state">No parity report was computed for this verification.</div>
      ) : (
        <>
          {parity.firstDivergence ? (
            <div className="error-state">First divergence: {parity.firstDivergence}</div>
          ) : (
            <div className="empty-state">No divergence found — every compared trade matched within tolerance ({parity.toleranceVersion}).</div>
          )}
          <table className="kv-table" style={{ marginTop: 12 }}>
            <thead>
              <tr>
                <th>Field</th>
                <th>Local</th>
                <th>TradingView-reported</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Closed trade count</th>
                <td>{parity.closedTradeCountLocal}</td>
                <td>{notVerified(parity.closedTradeCountReported)}</td>
              </tr>
              <tr>
                <th>Net profit</th>
                <td>{Number(parity.netProfitLocal).toFixed(2)}</td>
                <td>{parity.netProfitReported === null ? <em>not verified</em> : Number(parity.netProfitReported).toFixed(2)}</td>
              </tr>
              <tr>
                <th>Commission</th>
                <td>{parity.commissionLocal === null ? "—" : Number(parity.commissionLocal).toFixed(2)}</td>
                <td>
                  <em>not verified this phase</em>
                </td>
              </tr>
              <tr>
                <th>Max drawdown</th>
                <td>{parity.maxDrawdownLocal === null ? "—" : Number(parity.maxDrawdownLocal).toFixed(4)}</td>
                <td>
                  <em>not verified this phase</em>
                </td>
              </tr>
              <tr>
                <th>Total return %</th>
                <td>{parity.totalReturnPctLocal === null ? "—" : Number(parity.totalReturnPctLocal).toFixed(2)}</td>
                <td>
                  <em>not verified this phase</em>
                </td>
              </tr>
              <tr>
                <th>First trade matches</th>
                <td colSpan={2}>{parity.firstTradeMatches === null ? "—" : parity.firstTradeMatches ? "Yes" : "No"}</td>
              </tr>
              <tr>
                <th>Last trade matches</th>
                <td colSpan={2}>{parity.lastTradeMatches === null ? "—" : parity.lastTradeMatches ? "Yes" : "No"}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
