"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { pauseForwardDeploymentAction, completeForwardDeploymentAction } from "../actions";

export function DeploymentActions({ deploymentId, status }: { deploymentId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canPause = status === "ACTIVE" || status === "DEGRADED";
  const canComplete = status !== "COMPLETED" && status !== "CANCELLED" && status !== "FAILED";

  const run = async (action: () => Promise<{ status: string }>) => {
    setBusy(true);
    setErrorMessage(null);
    try {
      await action();
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button type="button" disabled={busy || !canPause} onClick={() => run(() => pauseForwardDeploymentAction(deploymentId))}>
        Pause
      </button>{" "}
      <button type="button" disabled={busy || !canComplete} onClick={() => run(() => completeForwardDeploymentAction(deploymentId))}>
        Complete
      </button>
      {errorMessage ? <p className="error-state">{errorMessage}</p> : null}
    </div>
  );
}
