import { z } from "zod";
import {
  ArtefactIdSchema,
  CampaignIdSchema,
  HandoffIdSchema,
  AgentTaskIdSchema,
  StrategyIdSchema,
  StrategyVersionIdSchema,
} from "../ids.js";
import { AgentRoleSchema, HandoffStatusSchema } from "../enums.js";

export const HANDOFF_SCHEMA_VERSION = "1.0.0";

/** Spec section 8 — the one fully-specified agent-to-agent handoff envelope. */
export const HandoffSchema = z.object({
  schemaVersion: z.literal(HANDOFF_SCHEMA_VERSION),
  handoffId: HandoffIdSchema,
  campaignId: CampaignIdSchema,
  strategyId: StrategyIdSchema.nullable(),
  strategyVersionId: StrategyVersionIdSchema.nullable(),
  fromAgent: z.object({
    role: AgentRoleSchema,
    agentId: z.string().min(1),
    promptVersion: z.string().min(1),
  }),
  toRole: AgentRoleSchema,
  taskId: AgentTaskIdSchema,
  status: HandoffStatusSchema,
  summary: z.string().min(1),
  assumptions: z.array(z.string()),
  unknowns: z.array(z.string()),
  riskFlags: z.array(z.string()),
  artefactIds: z.array(ArtefactIdSchema),
  evidenceIds: z.array(z.string().uuid()),
  requestedAction: z.string().min(1),
  createdAt: z.string().datetime(),
});

export type Handoff = z.infer<typeof HandoffSchema>;

export const exampleHandoff = {
  schemaVersion: HANDOFF_SCHEMA_VERSION,
  handoffId: "018f4b3a-6e3a-7c4e-9b1a-000000000001",
  campaignId: "018f4b3a-6e3a-7c4e-9b1a-000000000002",
  strategyId: null,
  strategyVersionId: null,
  fromAgent: {
    role: "INDICATOR_RESEARCHER",
    agentId: "indicator-researcher-1",
    promptVersion: "sha256:9f2c1a4e5b6d7c8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f",
  },
  toRole: "STRATEGY_ARCHITECT",
  taskId: "018f4b3a-6e3a-7c4e-9b1a-000000000003",
  status: "COMPLETE",
  summary: "Momentum indicator candidate validated on 4h BTCUSDT with no repainting.",
  assumptions: ["Warm-up of 200 bars is sufficient for EMA convergence."],
  unknowns: ["Behaviour during low-liquidity holiday sessions is untested."],
  riskFlags: [],
  artefactIds: ["018f4b3a-6e3a-7c4e-9b1a-000000000004"],
  evidenceIds: ["018f4b3a-6e3a-7c4e-9b1a-000000000005"],
  requestedAction: "Create a deterministic strategy definition using this indicator.",
  createdAt: "2026-08-07T12:00:00Z",
} satisfies z.input<typeof HandoffSchema>;
