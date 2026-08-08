/**
 * CLAUDE.md section 11.1's exact interface. Provider adapters must not
 * contain research workflow logic — a provider's only job is turning a
 * prompt + task contract into a raw JSON-ish payload; output-validation.ts
 * owns the Zod-validation/retry flow, agent-run.ts owns persistence.
 */
export interface StructuredGenerationRequest<TInput> {
  role: string;
  promptText: string;
  input: TInput;
}

export interface StructuredGenerationResult<TOutput> {
  raw: unknown;
  output: TOutput;
  costUsd: number;
  tokensUsed: number;
}

export interface ModelProvider {
  generateStructured<TInput, TOutput>(
    request: StructuredGenerationRequest<TInput>,
  ): Promise<StructuredGenerationResult<TOutput>>;
}
