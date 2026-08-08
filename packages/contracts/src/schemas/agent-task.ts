import { z } from "zod";
import { AgentTaskIdSchema, CampaignIdSchema, HandoffIdSchema, ResearchTaskIdSchema } from "../ids.js";
import { AgentRoleSchema, JobStatusSchema } from "../enums.js";

export const AGENT_TASK_SCHEMA_VERSION = "1.0.0";

/**
 * No dedicated "AgentTask" schema exists in the spec. Designed from spec
 * section 14.9's job design rules (idempotent, retryable, time-bounded,
 * budget-aware, correlated to a task, safe after worker restart, explicit
 * about side effects) and the orchestrator's task inputs described in
 * section 7.1 (allowed markets/symbols/timeframes, budget, approval policy,
 * datasets/tools).
 */
export const AgentTaskSchema = z.object({
  schemaVersion: z.literal(AGENT_TASK_SCHEMA_VERSION),
  agentTaskId: AgentTaskIdSchema,
  campaignId: CampaignIdSchema,
  researchTaskId: ResearchTaskIdSchema,
  role: AgentRoleSchema,
  status: JobStatusSchema,
  correlationId: z.string().uuid(),
  idempotencyKey: z.string().min(1),
  promptVersion: z.string().min(1),
  inputHandoffId: HandoffIdSchema.nullable(),
  allowedTools: z.array(z.string().min(1)),
  budget: z.object({
    maxTokens: z.number().int().positive(),
    maxCostUsd: z.number().positive(),
    maxDurationSeconds: z.number().int().positive(),
  }),
  sideEffects: z.array(z.string()),
  createdAt: z.string().datetime(),
  startedAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
});

export type AgentTask = z.infer<typeof AgentTaskSchema>;

export const exampleAgentTask = {
  schemaVersion: AGENT_TASK_SCHEMA_VERSION,
  agentTaskId: "018f4b3a-6e3a-7c4e-9b1a-000000000050",
  campaignId: "018f4b3a-6e3a-7c4e-9b1a-000000000002",
  researchTaskId: "018f4b3a-6e3a-7c4e-9b1a-000000000051",
  role: "STRATEGY_ARCHITECT",
  status: "QUEUED",
  correlationId: "018f4b3a-6e3a-7c4e-9b1a-000000000052",
  idempotencyKey: "agent-task:018f4b3a-6e3a-7c4e-9b1a-000000000050:v1",
  promptVersion: "sha256:2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c",
  inputHandoffId: "018f4b3a-6e3a-7c4e-9b1a-000000000001",
  allowedTools: ["internal_indicator_library", "pine_docs"],
  budget: { maxTokens: 200000, maxCostUsd: 2.5, maxDurationSeconds: 600 },
  sideEffects: ["writes StrategyDefinition artefact"],
  createdAt: "2026-08-07T12:00:00Z",
  startedAt: null,
  completedAt: null,
} satisfies z.input<typeof AgentTaskSchema>;
