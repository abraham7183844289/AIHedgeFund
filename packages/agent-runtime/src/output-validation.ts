import type { z } from "zod";
import type { ModelProvider, StructuredGenerationRequest } from "./provider.js";

export interface StructuredGenerationOutcome<TOutput> {
  status: "COMPLETE" | "FAILED";
  output?: TOutput;
  rawResponses: unknown[];
  validationErrors?: string[];
  costUsd: number;
  tokensUsed: number;
}

function tryParseJson(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function formatZodErrors(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
}

/**
 * CLAUDE.md section 11.3's exact flow: send role prompt and task contract,
 * receive model output, parse JSON, validate with Zod, retry once on
 * failure with the exact validation errors appended, and mark the run
 * failed if still invalid. Raw provider output for every attempt is
 * returned in `rawResponses` for the caller to preserve in protected
 * diagnostics storage (step 7) — this function itself doesn't decide
 * storage, that's agent-run.ts's job (step 8: safe summaries only in
 * normal records).
 */
export async function runStructuredGeneration<TInput, TOutput>(
  provider: ModelProvider,
  schema: z.ZodType<TOutput>,
  request: StructuredGenerationRequest<TInput>,
): Promise<StructuredGenerationOutcome<TOutput>> {
  const rawResponses: unknown[] = [];
  let costUsd = 0;
  let tokensUsed = 0;

  async function attempt(promptText: string) {
    const result = await provider.generateStructured<TInput, unknown>({ ...request, promptText });
    rawResponses.push(result.raw);
    costUsd += result.costUsd;
    tokensUsed += result.tokensUsed;
    return schema.safeParse(tryParseJson(result.raw));
  }

  const first = await attempt(request.promptText);
  if (first.success) {
    return { status: "COMPLETE", output: first.data, rawResponses, costUsd, tokensUsed };
  }

  const retryPromptText = [
    request.promptText,
    "",
    "Your previous response failed schema validation with these exact errors:",
    ...formatZodErrors(first.error).map((line) => `- ${line}`),
    "Correct these and resend the full structured response.",
  ].join("\n");

  const second = await attempt(retryPromptText);
  if (second.success) {
    return { status: "COMPLETE", output: second.data, rawResponses, costUsd, tokensUsed };
  }

  return {
    status: "FAILED",
    rawResponses,
    validationErrors: formatZodErrors(second.error),
    costUsd,
    tokensUsed,
  };
}
