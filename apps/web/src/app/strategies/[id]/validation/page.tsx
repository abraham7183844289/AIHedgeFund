import { listValidationReports } from "@/lib/api-client";
import { RequestValidationButton } from "./request-validation-button";

/**
 * CLAUDE.md section 27 item 13's narrowed Validation Lab (see
 * @arf-os/validation's README): the spec section 15.8 Summary panel
 * only -- evidence grade, promotion recommendation, hard failures,
 * strongest rejection case, unresolved questions -- for a single
 * strategy's latest version. The other eleven analysis panels (Monte
 * Carlo, parameter-neighbourhood heatmaps, segment stability charts,
 * etc.) need robustness-test infrastructure this build doesn't have.
 */
export default async function ValidationLabPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const reports = await listValidationReports(id);

  return (
    <div>
      <h1 className="page-title">Validation Lab</h1>
      <p>
        <a href={`/strategies/${id}`}>&larr; Back to strategy</a>
      </p>
      <RequestValidationButton strategyId={id} />

      {reports.items.length === 0 ? (
        <div className="empty-state">No validation reports yet. Request one above.</div>
      ) : (
        <table className="kv-table" style={{ marginTop: 16 }}>
          <thead>
            <tr>
              <th>Report</th>
              <th>Evidence grade</th>
              <th>Recommendation</th>
              <th>Hard failures</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {reports.items.map((report) => (
              <tr key={report.id}>
                <td>
                  <a href={`/strategies/${id}/validation/${report.id}`}>{report.id.slice(0, 8)}</a>
                </td>
                <td>
                  <span className="badge">{report.evidenceGrade}</span>
                </td>
                <td>{report.promotionRecommendation}</td>
                <td>{report.hardFailures.length}</td>
                <td>{new Date(report.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
