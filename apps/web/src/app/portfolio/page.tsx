import { listPortfolioCandidates, listPortfolioSnapshots } from "@/lib/api-client";
import { BuildSnapshotForm } from "./build-snapshot-form";

/**
 * CLAUDE.md section 27 item 17's Portfolio Research (spec section 7.11),
 * scoped per @arf-os/metrics' README to return correlation and symbol
 * concentration only -- signal/exposure overlap, capacity assumptions,
 * stress tests, risk-budget proposals, and redundancy analysis are
 * deferred. Candidates are strategies whose latest version reached
 * PAPER_APPROVED (the real workflow_transitions gate, same as the
 * Forward Test Monitor's deployment creation).
 */
export default async function PortfolioResearchPage() {
  const [candidates, snapshots] = await Promise.all([listPortfolioCandidates(), listPortfolioSnapshots()]);

  return (
    <div>
      <h1 className="page-title">Portfolio Research</h1>
      <p>Evaluate PAPER_APPROVED strategies as a portfolio: return correlation and symbol concentration across a chosen set.</p>

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 16 }}>
        Build a snapshot
      </h2>
      <BuildSnapshotForm candidates={candidates.items} />

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Previous snapshots
      </h2>
      {snapshots.items.length === 0 ? (
        <div className="empty-state">No portfolio snapshots yet.</div>
      ) : (
        <table className="kv-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Strategies</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {snapshots.items.map((snapshot) => (
              <tr key={snapshot.id}>
                <td>
                  <a href={`/portfolio/${snapshot.id}`}>{snapshot.name}</a>
                </td>
                <td>{snapshot.strategyVersionIds.length}</td>
                <td>{new Date(snapshot.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
