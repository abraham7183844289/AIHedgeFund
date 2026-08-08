"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createPromptVersionAction } from "./actions";

export function CreatePromptForm({ role }: { role: string }) {
  const router = useRouter();
  const [semanticVersion, setSemanticVersion] = useState("0.1.0");
  const [promptText, setPromptText] = useState("");
  const [status, setStatus] = useState<"idle" | "running" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const submit = async () => {
    if (!semanticVersion.trim() || !promptText.trim()) {
      setStatus("error");
      setErrorMessage("Semantic version and prompt text are both required.");
      return;
    }
    setStatus("running");
    setErrorMessage(null);
    try {
      await createPromptVersionAction(role, { semanticVersion, promptText });
      setPromptText("");
      router.refresh();
      setStatus("idle");
    } catch (error) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "Failed to create the prompt version.");
    }
  };

  return (
    <div>
      <div>
        <label htmlFor="semantic-version">Semantic version</label>
        <br />
        <input id="semantic-version" value={semanticVersion} onChange={(e) => setSemanticVersion(e.target.value)} />
      </div>
      <div style={{ marginTop: 8 }}>
        <label htmlFor="prompt-text">Prompt text</label>
        <br />
        <textarea id="prompt-text" rows={4} value={promptText} onChange={(e) => setPromptText(e.target.value)} style={{ width: "100%" }} />
      </div>
      <div style={{ marginTop: 8 }}>
        <button type="button" onClick={submit} disabled={status === "running"}>
          {status === "running" ? "Creating…" : "Create DRAFT prompt version"}
        </button>
        {status === "error" && errorMessage ? <p className="error-state">{errorMessage}</p> : null}
      </div>
    </div>
  );
}
