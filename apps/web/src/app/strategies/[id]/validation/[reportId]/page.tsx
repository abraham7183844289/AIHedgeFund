import { notFound } from "next/navigation";
import { ApiError, getValidationReportDetail } from "@/lib/api-client";

/**
 * CLAUDE.md section 18.3: decision-relevant screens must show the exact
 * strategy version, mandatory evidence status, validator recommendation,
 * hard failures, and the strongest rejection case -- never a one-click
 * approval that hides the evidence. "Gate checklist" here is the
 * unresolved-questions list: each entry is an evidence category this
 * build could not compute, shown as an open gate rather than silently
 * omitted (see @arf-os/validation's README for why those categories are
 * empty).
 */
export default async function ValidationReportDetailPage({ params }: { params: Promise<{ id: string; reportId: string }> }) {
  const { id, reportId } = await params;
  const { report } = await getValidationReportDetail(reportId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });

  return (
    <div>
      <p>
        <a href={`/strategies/${id}/validation`}>&larr; Back to Validation Lab</a>
      </p>
      <div className="detail-header">
        <h1 className="detail-header__title">Validation report {report.id.slice(0, 8)}</h1>
        <span className="badge">{report.evidenceGrade}</span>
      </div>

      <table className="kv-table">
        <tbody>
          <tr>
            <th>Strategy version</th>
            <td>{report.strategyVersionId}</td>
          </tr>
          <tr>
            <th>Promotion recommendation</th>
            <td>
              <span className="badge">{report.promotionRecommendation}</span>
            </td>
          </tr>
          <tr>
            <th>Independent of creator</th>
            <td>{report.independentOfCreator ? "Yes — CLAUDE.md 3.4 role separation held" : "No"}</td>
          </tr>
          <tr>
            <th>Strongest rejection case</th>
            <td>{report.rejectionCase}</td>
          </tr>
          <tr>
            <th>Created</th>
            <td>{new Date(report.createdAt).toLocaleString()}</td>
          </tr>
        </tbody>
      </table>

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Hard failures
      </h2>
      {report.hardFailures.length === 0 ? (
        <div className="empty-state">No hard failures.</div>
      ) : (
        <ul>
          {report.hardFailures.map((failure, i) => (
            <li key={i} className="error-state">
              {failure}
            </li>
          ))}
        </ul>
      )}

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Soft concerns
      </h2>
      {report.softConcerns.length === 0 ? (
        <div className="empty-state">No soft concerns.</div>
      ) : (
        <ul>
          {report.softConcerns.map((concern, i) => (
            <li key={i}>{concern}</li>
          ))}
        </ul>
      )}

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Gate checklist (unresolved questions)
      </h2>
      {report.unresolvedQuestions.length === 0 ? (
        <div className="empty-state">No unresolved evidence categories.</div>
      ) : (
        <ul>
          {report.unresolvedQuestions.map((question, i) => (
            <li key={i}>
              <span className="badge">Unresolved</span> {question}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
