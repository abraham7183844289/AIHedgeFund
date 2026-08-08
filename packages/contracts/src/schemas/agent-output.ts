import { z } from "zod";
import { AgentRunIdSchema, AgentTaskIdSchema } from "../ids.js";
import { AgentOutputStatusSchema } from "../enums.js";

export const AGENT_OUTPUT_SCHEMA_VERSION = "1.0.0";

/**
 * No dedicated "AgentOutput" schema exists in the spec. Designed directly
 * from spec section 6.2's rules that every agent must: accept/return typed
 * structured data, state assumptions/unknowns, cite sources, produce a
 * confidence score, record rejected alternatives, and return BLOCKED instead
 * of inventing data. `payload` is intentionally `unknown` — the caller
 * validates it against the specific artefact schema the task requested
 * (StrategyDefinition, Handoff, etc).
 */
export const AgentOutputSchema = z.object({
  schemaVersion: z.literal(AGENT_OUTPUT_SCHEMA_VERSION),
  agentRunId: AgentRunIdSchema,
  agentTaskId: AgentTaskIdSchema,
  status: AgentOutputStatusSchema,
  payload: z.unknown(),
  summary: z.string().min(1),
  assumptions: z.array(z.string()),
  unknowns: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  sources: z.array(
    z.object({
      title: z.string().min(1),
      url: z.string().url().optional(),
    }),
  ),
  rejectedAlternatives: z.array(z.string()),
  blockedReason: z.string().min(1).optional(),
  costUsd: z.number().nonnegative(),
  tokensUsed: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
});

export type AgentOutput = z.infer<typeof AgentOutputSchema>;

export const exampleAgentOutput = {
  schemaVersion: AGENT_OUTPUT_SCHEMA_VERSION,
  agentRunId: "018f4b3a-6e3a-7c4e-9b1a-000000000060",
  agentTaskId: "018f4b3a-6e3a-7c4e-9b1a-000000000050",
  status: "COMPLETE",
  payload: { strategyDefinitionId: "018f4b3a-6e3a-7c4e-9b1a-000000000061" },
  summary: "Drafted EMA trend-continuation strategy definition with 4 declared parameters.",
  assumptions: ["Session filter not required for a perpetual, 24/7 market."],
  unknowns: ["Behaviour under funding-rate regime shifts is untested."],
  confidence: 0.72,
  sources: [{ title: "Internal indicator library: ema_relation" }],
  rejectedAlternatives: ["Considered and rejected a triple-EMA ribbon: added parameters without evidence of benefit."],
  costUsd: 0.014,
  tokensUsed: 8213,
  createdAt: "2026-08-07T12:05:00Z",
} satisfies z.input<typeof AgentOutputSchema>;
