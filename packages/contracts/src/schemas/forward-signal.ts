import { z } from "zod";
import { ForwardDeploymentIdSchema, ForwardSignalIdSchema, StrategyVersionIdSchema } from "../ids.js";

export const FORWARD_SIGNAL_SCHEMA_VERSION = "arf.signal.v1";

/**
 * Spec section 11.10 gives this as a "conceptual payload" example for
 * `arf.signal.v1`, with only `ENTRY_LONG` shown for `eventType` — the other
 * values here are inferred by symmetry (entry/exit x long/short, plus a
 * flatten signal) and not verbatim from the spec. The idempotency key
 * formula (section 13.7) is `sha256(deploymentId + strategyVersionId +
 * eventType + barTime + orderId)`; the hash itself is computed by the
 * forward-webhook worker in a later phase, so `idempotencyKey` here is
 * optional and only populated once that worker has processed the signal.
 */
export const ForwardSignalEventTypeSchema = z.enum([
  "ENTRY_LONG",
  "ENTRY_SHORT",
  "EXIT_LONG",
  "EXIT_SHORT",
  "FLATTEN",
]);
export type ForwardSignalEventType = z.infer<typeof ForwardSignalEventTypeSchema>;

export const ForwardSignalSchema = z.object({
  schema: z.literal(FORWARD_SIGNAL_SCHEMA_VERSION),
  forwardSignalId: ForwardSignalIdSchema,
  deploymentId: ForwardDeploymentIdSchema,
  strategyVersionId: StrategyVersionIdSchema,
  eventId: z.string().min(1),
  eventType: ForwardSignalEventTypeSchema,
  symbol: z.string().min(1),
  timeframe: z.string().min(1),
  barTime: z.string().datetime(),
  sentAt: z.string().datetime(),
  price: z.number().positive(),
  quantityModel: z.enum(["fixed", "cash", "percent_of_equity"]),
  stopPrice: z.number().positive().nullable(),
  targetPrice: z.number().positive().nullable(),
  idempotencyKey: z.string().min(1).optional(),
});

export type ForwardSignal = z.infer<typeof ForwardSignalSchema>;

export const exampleForwardSignal = {
  schema: FORWARD_SIGNAL_SCHEMA_VERSION,
  forwardSignalId: "018f4b3a-6e3a-7c4e-9b1a-0000000000b0",
  deploymentId: "018f4b3a-6e3a-7c4e-9b1a-0000000000b1",
  strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000030",
  eventId: "018f4b3a-6e3a-7c4e-9b1a-0000000000b2",
  eventType: "ENTRY_LONG",
  symbol: "BYBIT:BTCUSDT.P",
  timeframe: "60",
  barTime: "2026-08-04T17:00:00Z",
  sentAt: "2026-08-04T18:00:01Z",
  price: 100000.0,
  quantityModel: "percent_of_equity",
  stopPrice: 98000.0,
  targetPrice: 104000.0,
} satisfies z.input<typeof ForwardSignalSchema>;
