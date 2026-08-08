import { z } from "zod";
import { IdempotencyRecordIdSchema } from "../ids.js";

export const IDEMPOTENCY_RECORD_SCHEMA_VERSION = "1.0.0";

/**
 * Not named or shaped anywhere in the spec — this exists purely to satisfy
 * CLAUDE.md section 3.6 ("Every side-effecting command and background job
 * must be idempotent. Use: request idempotency keys, deterministic job
 * keys, ...") and the API's `Idempotency-Key` header contract (section
 * 17.5: "Persist the key, actor, request hash, and response reference.
 * Reject key reuse with a different request body.").
 */
export const IdempotencyRecordSchema = z.object({
  schemaVersion: z.literal(IDEMPOTENCY_RECORD_SCHEMA_VERSION),
  idempotencyRecordId: IdempotencyRecordIdSchema,
  key: z.string().min(1),
  actorId: z.string().min(1),
  requestHash: z.string().min(1),
  responseRef: z.string().min(1).nullable(),
  createdAt: z.string().datetime(),
});

export type IdempotencyRecord = z.infer<typeof IdempotencyRecordSchema>;

export const exampleIdempotencyRecord = {
  schemaVersion: IDEMPOTENCY_RECORD_SCHEMA_VERSION,
  idempotencyRecordId: "018f4b3a-6e3a-7c4e-9b1a-0000000000e0",
  key: "campaign-create:018f4b3a-6e3a-7c4e-9b1a-0000000000e1",
  actorId: "user_kleinmanabraham",
  requestHash: "sha256:8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c",
  responseRef: null,
  createdAt: "2026-08-07T12:00:00Z",
} satisfies z.input<typeof IdempotencyRecordSchema>;
