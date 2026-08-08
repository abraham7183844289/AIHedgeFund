"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PortfolioCandidate } from "@/lib/api-client";
import { createPortfolioSnapshotAction } from "./actions";

export function BuildSnapshotForm({ candidates }: { candidates: PortfolioCandidate[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<"idle" | "running" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  const toggle = (strategyVersionId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(strategyVersionId)) next.delete(strategyVersionId);
      else next.add(strategyVersionId);
      return next;
    });
  };

  const submit = async () => {
    if (!name.trim() || selected.size < 2) {
      setStatus("error");
      setErrorMessage("Name the snapshot and pick at least 2 candidates.");
      return;
    }
    setStatus("running");
    setErrorMessage(null);
    try {
      const { portfolioSnapshotId } = await createPortfolioSnapshotAction({ name, strategyVersionIds: [...selected] }, crypto.randomUUID());
      setCreatedId(portfolioSnapshotId);
      setStatus("idle");
      router.refresh();
    } catch (error) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "Failed to build the snapshot.");
    }
  };

  if (candidates.length === 0) {
    return <div className="empty-state">No PAPER_APPROVED strategies are available yet -- a strategy needs to reach PAPER_APPROVED and have a completed backtest run before it can join a portfolio snapshot.</div>;
  }

  return (
    <div>
      <table className="kv-table">
        <thead>
          <tr>
            <th></th>
            <th>Strategy</th>
            <th>Version</th>
            <th>Symbol</th>
          </tr>
        </thead>
        <tbody>
          {candidates.map((candidate) => (
            <tr key={candidate.strategyVersionId}>
              <td>
                <input
                  type="checkbox"
                  aria-label={`Select ${candidate.strategyName}`}
                  checked={selected.has(candidate.strategyVersionId)}
                  disabled={candidate.backtestRunId === null}
                  onChange={() => toggle(candidate.strategyVersionId)}
                />
              </td>
              <td>{candidate.strategyName}</td>
              <td>v{candidate.versionNumber}</td>
              <td>{candidate.symbol ?? "No completed backtest run yet"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ marginTop: 8 }}>
        <label htmlFor="snapshot-name">Snapshot name</label>
        <br />
        <input id="snapshot-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div style={{ marginTop: 8 }}>
        <button type="button" onClick={submit} disabled={status === "running"}>
          {status === "running" ? "Building…" : "Build snapshot"}
        </button>
        {status === "error" && errorMessage ? <p className="error-state">{errorMessage}</p> : null}
      </div>
      {createdId ? (
        <p className="empty-state" style={{ marginTop: 8 }}>
          Snapshot created. <a href={`/portfolio/${createdId}`}>View this snapshot</a>.
        </p>
      ) : null}
    </div>
  );
}
