import { listBenchmarkSuitesForRole, listPromptVersionsForRole, getScorecardForRole } from "@/lib/api-client";
import { CreatePromptForm } from "./create-prompt-form";
import { PromptVersionActions } from "./prompt-version-actions";
import { SubmitRunForm } from "./submit-run-form";

/**
 * CLAUDE.md section 27 item 16's Practice Arena, one role at a time (spec
 * section 15.13: benchmark suites, hidden vs visible tasks, champion/
 * challenger comparison, role-specific scorecards, promotion approval).
 * Benchmark suites/tasks are admin-curated fixtures (see infra/seed.ts) --
 * no create-suite UI this phase, same "registry, not a full CRUD screen"
 * precedent as the Backtest Lab's dataset selection.
 */
export default async function PracticeArenaRolePage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  const [suites, prompts, scorecard] = await Promise.all([listBenchmarkSuitesForRole(role), listPromptVersionsForRole(role), getScorecardForRole(role)]);

  const allTasks = suites.items.flatMap((suite) => suite.tasks);
  const eligiblePrompts = prompts.items.filter((p) => p.status === "CHALLENGER" || p.status === "APPROVED");

  return (
    <div>
      <p>
        <a href="/practice">&larr; Back to Practice Arena</a>
      </p>
      <div className="detail-header">
        <h1 className="detail-header__title">{role}</h1>
      </div>

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 16 }}>
        Benchmark suites
      </h2>
      {suites.items.length === 0 ? (
        <div className="empty-state">No benchmark suites exist for this role yet.</div>
      ) : (
        suites.items.map((suite) => (
          <div key={suite.id} style={{ marginBottom: 12 }}>
            <strong>{suite.name}</strong> — {suite.description}
            <table className="kv-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Visibility</th>
                </tr>
              </thead>
              <tbody>
                {suite.tasks.map((task) => (
                  <tr key={task.id}>
                    <td>{task.name}</td>
                    <td>
                      <span className="badge">{task.isHidden ? "HIDDEN" : "VISIBLE"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))
      )}

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Prompt versions
      </h2>
      <CreatePromptForm role={role} />
      {prompts.items.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 8 }}>
          No prompt versions exist for this role yet.
        </div>
      ) : (
        <table className="kv-table" id="prompt-versions-table" style={{ marginTop: 8 }}>
          <thead>
            <tr>
              <th>Version</th>
              <th>Status</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {prompts.items.map((prompt) => (
              <tr key={prompt.id}>
                <td>{prompt.semanticVersion}</td>
                <td>
                  <span className="badge">{prompt.status}</span>
                </td>
                <td>{new Date(prompt.createdAt).toLocaleString()}</td>
                <td>
                  <PromptVersionActions id={prompt.id} status={prompt.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Submit a practice run
      </h2>
      <SubmitRunForm
        tasks={allTasks.map((t) => ({ id: t.id, name: t.name }))}
        prompts={eligiblePrompts.map((p) => ({ id: p.id, semanticVersion: p.semanticVersion, status: p.status }))}
      />

      <h2 className="page-title" style={{ fontSize: 16, marginTop: 24 }}>
        Scorecard
      </h2>
      {scorecard.items.length === 0 ? (
        <div className="empty-state">No practice runs yet — the scorecard will populate once at least one run is submitted.</div>
      ) : (
        <table className="kv-table" id="scorecard-table">
          <thead>
            <tr>
              <th>Version</th>
              <th>Status</th>
              <th>Average score</th>
              <th>Sample size</th>
            </tr>
          </thead>
          <tbody>
            {scorecard.items.map((entry) => (
              <tr key={entry.promptVersionId}>
                <td>{entry.semanticVersion}</td>
                <td>
                  <span className="badge">{entry.status}</span>
                </td>
                <td>{entry.averageScore === null ? "—" : entry.averageScore.toFixed(4)}</td>
                <td>{entry.sampleSize}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
