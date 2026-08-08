"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { submitPracticeRunAction } from "./actions";

interface TaskOption {
  id: string;
  name: string;
}

interface PromptOption {
  id: string;
  semanticVersion: string;
  status: string;
}

/**
 * No live model provider exists (see @arf-os/agent-runtime's README) --
 * a "candidate output" is pasted in as JSON here by a human running a
 * practice attempt, the same human-assisted posture the TradingView
 * Verification screen already uses for CSV paste.
 */
export function SubmitRunForm({ tasks, prompts }: { tasks: TaskOption[]; prompts: PromptOption[] }) {
  const router = useRouter();
  const [taskId, setTaskId] = useState(tasks[0]?.id ?? "");
  const [promptVersionId, setPromptVersionId] = useState(prompts[0]?.id ?? "");
  const [candidateOutputText, setCandidateOutputText] = useState("{}");
  const [status, setStatus] = useState<"idle" | "running" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; matchedFields: string[]; mismatchedFields: string[] } | null>(null);

  const submit = async () => {
    if (!taskId || !promptVersionId) {
      setStatus("error");
      setErrorMessage("Pick a benchmark task and a prompt version.");
      return;
    }
    let candidateOutput: unknown;
    try {
      candidateOutput = JSON.parse(candidateOutputText);
    } catch {
      setStatus("error");
      setErrorMessage("Candidate output must be valid JSON.");
      return;
    }
    setStatus("running");
    setErrorMessage(null);
    setResult(null);
    try {
      const response = await submitPracticeRunAction(taskId, { promptVersionId, candidateOutput }, crypto.randomUUID());
      setResult({ score: response.score, matchedFields: response.matchedFields, mismatchedFields: response.mismatchedFields });
      router.refresh();
      setStatus("idle");
    } catch (error) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "Failed to submit the practice run.");
    }
  };

  if (tasks.length === 0 || prompts.length === 0) {
    return <div className="empty-state">Submitting a practice run needs at least one benchmark task and one prompt version for this role.</div>;
  }

  return (
    <div>
      <div>
        <label htmlFor="task-select">Benchmark task</label>
        <br />
        <select id="task-select" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
          {tasks.map((task) => (
            <option key={task.id} value={task.id}>
              {task.name}
            </option>
          ))}
        </select>
      </div>
      <div style={{ marginTop: 8 }}>
        <label htmlFor="prompt-select">Prompt version</label>
        <br />
        <select id="prompt-select" value={promptVersionId} onChange={(e) => setPromptVersionId(e.target.value)}>
          {prompts.map((prompt) => (
            <option key={prompt.id} value={prompt.id}>
              {prompt.semanticVersion} ({prompt.status})
            </option>
          ))}
        </select>
      </div>
      <div style={{ marginTop: 8 }}>
        <label htmlFor="candidate-output">Candidate output (JSON)</label>
        <br />
        <textarea id="candidate-output" rows={4} value={candidateOutputText} onChange={(e) => setCandidateOutputText(e.target.value)} style={{ width: "100%", fontFamily: "monospace" }} />
      </div>
      <div style={{ marginTop: 8 }}>
        <button type="button" onClick={submit} disabled={status === "running"}>
          {status === "running" ? "Scoring…" : "Submit practice run"}
        </button>
        {status === "error" && errorMessage ? <p className="error-state">{errorMessage}</p> : null}
      </div>
      {result ? (
        <div className="empty-state" style={{ marginTop: 8 }}>
          Score: {result.score.toFixed(4)} — matched: {result.matchedFields.join(", ") || "none"}; mismatched: {result.mismatchedFields.join(", ") || "none"}
        </div>
      ) : null}
    </div>
  );
}
