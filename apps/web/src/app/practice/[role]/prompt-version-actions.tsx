"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { markPromptVersionAsChallengerAction, decidePromptPromotionAction } from "./actions";

export function PromptVersionActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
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

  if (status === "DRAFT") {
    return (
      <div>
        <button type="button" disabled={busy} onClick={() => run(() => markPromptVersionAsChallengerAction(id))}>
          Mark as challenger
        </button>
        {errorMessage ? <p className="error-state">{errorMessage}</p> : null}
      </div>
    );
  }

  if (status === "CHALLENGER") {
    return (
      <div>
        <button type="button" disabled={busy} onClick={() => run(() => decidePromptPromotionAction(id, "PROMOTED", crypto.randomUUID()))}>
          Promote
        </button>{" "}
        <button type="button" disabled={busy} onClick={() => run(() => decidePromptPromotionAction(id, "REJECTED", crypto.randomUUID()))}>
          Reject
        </button>
        {errorMessage ? <p className="error-state">{errorMessage}</p> : null}
      </div>
    );
  }

  return <span>—</span>;
}
