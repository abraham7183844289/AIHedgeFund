"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { requestVerificationAction } from "./actions";

/**
 * CLAUDE.md section 13.2's human-assisted workflow: the operator has
 * already compiled the exact Pine source in TradingView, run the
 * Strategy Report, and exported both CSVs -- this form is where they
 * paste that exported text. No file picker/presigned upload exists yet
 * (see @arf-os/tradingview's README "Known limitations"), so this is a
 * deliberate textarea-paste MVP, not a placeholder.
 */
export function UploadVerificationForm({ strategyId }: { strategyId: string }) {
  const router = useRouter();
  const [performanceSummaryCsv, setPerformanceSummaryCsv] = useState("");
  const [listOfTradesCsv, setListOfTradesCsv] = useState("");
  const [status, setStatus] = useState<"idle" | "running" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const submit = async () => {
    if (!performanceSummaryCsv || !listOfTradesCsv) {
      setStatus("error");
      setErrorMessage("Paste both the Performance Summary and List of Trades CSVs before submitting.");
      return;
    }
    setStatus("running");
    setErrorMessage(null);
    try {
      const { tradingviewVerificationId } = await requestVerificationAction(
        strategyId,
        { performanceSummaryCsv, listOfTradesCsv },
        crypto.randomUUID(),
      );
      router.push(`/strategies/${strategyId}/verification/${tradingviewVerificationId}`);
      router.refresh();
    } catch (error) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "Failed to create the verification.");
    }
  };

  return (
    <div>
      <div>
        <label htmlFor="performance-summary-csv">Performance Summary CSV</label>
        <br />
        <textarea
          id="performance-summary-csv"
          rows={6}
          style={{ width: "100%", fontFamily: "monospace" }}
          value={performanceSummaryCsv}
          onChange={(e) => setPerformanceSummaryCsv(e.target.value)}
          placeholder="Paste the exported Performance Summary CSV here"
        />
      </div>
      <div style={{ marginTop: 12 }}>
        <label htmlFor="list-of-trades-csv">List of Trades CSV</label>
        <br />
        <textarea
          id="list-of-trades-csv"
          rows={6}
          style={{ width: "100%", fontFamily: "monospace" }}
          value={listOfTradesCsv}
          onChange={(e) => setListOfTradesCsv(e.target.value)}
          placeholder="Paste the exported List of Trades CSV here"
        />
      </div>
      <div style={{ marginTop: 12 }}>
        <button type="button" onClick={submit} disabled={status === "running"}>
          {status === "running" ? "Verifying…" : "Submit verification"}
        </button>
        {status === "error" && errorMessage ? <p className="error-state">{errorMessage}</p> : null}
      </div>
    </div>
  );
}
