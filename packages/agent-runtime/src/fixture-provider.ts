import type { ModelProvider, StructuredGenerationRequest, StructuredGenerationResult } from "./provider.js";

/**
 * The build prompt's explicit suggestion for this milestone: "a provider
 * adapter or a deterministic fixture provider in development." No live
 * LLM API integration exists yet — this returns a pre-configured sequence
 * of raw responses, one per call, holding on the last entry once
 * exhausted. Tests use this to exercise CLAUDE.md section 11.3's retry
 * flow deterministically (e.g. an invalid response followed by a valid
 * one) without any network access or API key.
 */
export class FixtureModelProvider implements ModelProvider {
  private callCount = 0;

  constructor(
    private readonly responses: unknown[],
    private readonly usage: { costUsd: number; tokensUsed: number } = { costUsd: 0.001, tokensUsed: 100 },
  ) {
    if (responses.length === 0) {
      throw new Error("FixtureModelProvider requires at least one configured response.");
    }
  }

  async generateStructured<TInput, TOutput>(
    _request: StructuredGenerationRequest<TInput>,
  ): Promise<StructuredGenerationResult<TOutput>> {
    const index = Math.min(this.callCount, this.responses.length - 1);
    const raw = this.responses[index];
    this.callCount += 1;
    return { raw, output: raw as TOutput, costUsd: this.usage.costUsd, tokensUsed: this.usage.tokensUsed };
  }
}
