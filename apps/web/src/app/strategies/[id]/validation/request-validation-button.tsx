"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { requestValidationAction } from "./actions";

export function RequestValidationButton({ strategyId }: { strategyId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "running" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const run = async () => {
    setStatus("running");
    setErrorMessage(null);
    try {
      const { validationReportId } = await requestValidationAction(strategyId, crypto.randomUUID());
      router.push(`/strategies/${strategyId}/validation/${validationReportId}`);
      router.refresh();
    } catch (error) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "Failed to create the validation report.");
    }
  };

  return (
    <div>
      <button type="button" onClick={run} disabled={status === "running"}>
        {status === "running" ? "Validating…" : "Request validation"}
      </button>
      {status === "error" && errorMessage ? <p className="error-state">{errorMessage}</p> : null}
    </div>
  );
}
