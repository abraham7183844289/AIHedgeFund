import { z } from "zod";
import { DomainEventIdSchema } from "../ids.js";

export const DOMAIN_EVENT_SCHEMA_VERSION = "1.0.0";

/**
 * Spec section 14.8 domain event envelope. `eventType` is seeded with the
 * example event names from the spec but left open (not a closed enum) since
 * new event types will be added by later phases without needing a contracts
 * version bump.
 */
export const KNOWN_DOMAIN_EVENT_TYPES = [
  "campaign.created",
  "task.assigned",
  "agent_run.completed",
  "handoff.accepted",
  "strategy_version.created",
  "pine_compile.failed",
  "backtest.completed",
  "backtest.parity_failed",
  "validation.completed",
  "gate.passed",
  "gate.failed",
  "forward_signal.received",
  "forward_deployment.degraded",
  "committee_decision.created",
] as const;

export const DomainEventSchema = z.object({
  schemaVersion: z.literal(DOMAIN_EVENT_SCHEMA_VERSION),
  eventId: DomainEventIdSchema,
  eventType: z.string().min(1),
  eventTypeVersion: z.string().min(1),
  aggregateId: z.string().uuid(),
  aggregateVersion: z.number().int().nonnegative(),
  correlationId: z.string().uuid(),
  causationId: z.string().uuid().nullable(),
  actor: z.object({
    type: z.enum(["USER", "AGENT", "SYSTEM"]),
    id: z.string().min(1),
  }),
  timestamp: z.string().datetime(),
  payload: z.unknown(),
  traceId: z.string().min(1),
});

export type DomainEvent = z.infer<typeof DomainEventSchema>;

export const exampleDomainEvent = {
  schemaVersion: DOMAIN_EVENT_SCHEMA_VERSION,
  eventId: "018f4b3a-6e3a-7c4e-9b1a-000000000010",
  eventType: "strategy_version.created",
  eventTypeVersion: "1.0.0",
  aggregateId: "018f4b3a-6e3a-7c4e-9b1a-000000000011",
  aggregateVersion: 1,
  correlationId: "018f4b3a-6e3a-7c4e-9b1a-000000000012",
  causationId: null,
  actor: { type: "AGENT", id: "pine-engineer-1" },
  timestamp: "2026-08-07T12:00:00Z",
  payload: { strategyId: "018f4b3a-6e3a-7c4e-9b1a-000000000013", versionNumber: 1 },
  traceId: "trace-018f4b3a-6e3a-7c4e",
} satisfies z.input<typeof DomainEventSchema>;
