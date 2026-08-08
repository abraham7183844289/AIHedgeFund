"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createForwardDeploymentAction } from "./actions";

/**
 * CLAUDE.md section 16.2's manifest fields (quantity model/value,
 * starting capital) are declared once at creation and never edited --
 * "do not silently change the paper-fill model" -- so this form has no
 * corresponding edit screen, only create.
 */
export function CreateDeploymentForm({ strategyId }: { strategyId: string }) {
  const router = useRouter();
  const [quantityModel, setQuantityModel] = useState<"fixed" | "cash" | "percent_of_equity">("fixed");
  const [quantityValue, setQuantityValue] = useState("1");
  const [initialCapital, setInitialCapital] = useState("10000");
  const [status, setStatus] = useState<"idle" | "running" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [webhookToken, setWebhookToken] = useState<string | null>(null);
  const [forwardDeploymentId, setForwardDeploymentId] = useState<string | null>(null);

  const submit = async () => {
    const quantityValueNum = Number(quantityValue);
    const initialCapitalNum = Number(initialCapital);
    if (!(quantityValueNum > 0) || !(initialCapitalNum > 0)) {
      setStatus("error");
      setErrorMessage("Quantity value and initial capital must be positive numbers.");
      return;
    }
    setStatus("running");
    setErrorMessage(null);
    try {
      const { webhookToken: token, forwardDeploymentId: id } = await createForwardDeploymentAction(
        strategyId,
        { quantityModel, quantityValue: quantityValueNum, initialCapital: initialCapitalNum },
        crypto.randomUUID(),
      );
      setWebhookToken(token);
      setForwardDeploymentId(id);
      setStatus("idle");
      router.refresh();
    } catch (error) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "Failed to create the forward deployment.");
    }
  };

  return (
    <div>
      {webhookToken ? (
        <div className="empty-state">
          Deployment created. Webhook URL (shown once -- configure this in the TradingView alert now):
          <br />
          <code>/v1/webhooks/tradingview/{webhookToken}</code>
          <br />
          {forwardDeploymentId ? <a href={`/strategies/${strategyId}/forward/${forwardDeploymentId}`}>View this deployment</a> : null}
        </div>
      ) : (
        <div>
          <div>
            <label htmlFor="quantity-model">Quantity model</label>
            <br />
            <select id="quantity-model" value={quantityModel} onChange={(e) => setQuantityModel(e.target.value as typeof quantityModel)}>
              <option value="fixed">Fixed units</option>
              <option value="cash">Cash amount</option>
              <option value="percent_of_equity">Percent of equity</option>
            </select>
          </div>
          <div style={{ marginTop: 8 }}>
            <label htmlFor="quantity-value">Quantity value</label>
            <br />
            <input id="quantity-value" type="number" min="0" step="any" value={quantityValue} onChange={(e) => setQuantityValue(e.target.value)} />
          </div>
          <div style={{ marginTop: 8 }}>
            <label htmlFor="initial-capital">Initial capital (USD)</label>
            <br />
            <input id="initial-capital" type="number" min="0" step="any" value={initialCapital} onChange={(e) => setInitialCapital(e.target.value)} />
          </div>
          <div style={{ marginTop: 12 }}>
            <button type="button" onClick={submit} disabled={status === "running"}>
              {status === "running" ? "Creating…" : "Create forward deployment"}
            </button>
            {status === "error" && errorMessage ? <p className="error-state">{errorMessage}</p> : null}
          </div>
        </div>
      )}
    </div>
  );
}
