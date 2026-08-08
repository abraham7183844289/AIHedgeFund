"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { runBacktestAction } from "./actions";

/**
 * CLAUDE.md 17.5's Idempotency-Key is generated client-side per click
 * (crypto.randomUUID()), same as any real command client would do --
 * but the actual API call happens through runBacktestAction, a Server
 * Action, not a direct browser fetch. api-client.ts's dev credentials
 * are server-only env vars; a direct client-side fetch would need them
 * NEXT_PUBLIC_-prefixed, which would bundle a bearer token into
 * client-side JavaScript -- the wrong fix even for a dev-only token.
 */
export function RunBacktestButton({ strategyId }: { strategyId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "running" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const run = async () => {
    setStatus("running");
    setErrorMessage(null);
    try {
      const { backtestRunId } = await runBacktestAction(strategyId, crypto.randomUUID());
      router.push(`/strategies/${strategyId}/backtests/${backtestRunId}`);
      router.refresh();
    } catch (error) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "Failed to start the backtest run.");
    }
  };

  return (
    <div>
      <button type="button" onClick={run} disabled={status === "running"}>
        {status === "running" ? "Running…" : "Run backtest"}
      </button>
      {status === "error" && errorMessage ? <p className="error-state">{errorMessage}</p> : null}
    </div>
  );
}
