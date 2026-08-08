import { z } from "zod";
import { PaperFillIdSchema, PaperOrderIdSchema } from "../ids.js";

export const PAPER_FILL_SCHEMA_VERSION = "1.0.0";

/**
 * No dedicated schema exists in the spec (section 7.8 names `PaperFill[]`
 * as a required output; DB table `paper_fills`, no columns given). Designed
 * from the declared execution rules a paper fill is simulated against
 * (section 7.8) and the "fill-model lag" health-check field (section 7.8
 * responsibility list), which is why `latencyMs` is captured here.
 */
export const PaperFillSchema = z.object({
  schemaVersion: z.literal(PAPER_FILL_SCHEMA_VERSION),
  paperFillId: PaperFillIdSchema,
  paperOrderId: PaperOrderIdSchema,
  fillPrice: z.number().positive(),
  fillQuantity: z.number().positive(),
  feeUsd: z.number().nonnegative(),
  slippageTicks: z.number().nonnegative(),
  latencyMs: z.number().int().nonnegative(),
  filledAt: z.string().datetime(),
});

export type PaperFill = z.infer<typeof PaperFillSchema>;

export const examplePaperFill = {
  schemaVersion: PAPER_FILL_SCHEMA_VERSION,
  paperFillId: "018f4b3a-6e3a-7c4e-9b1a-0000000000d0",
  paperOrderId: "018f4b3a-6e3a-7c4e-9b1a-0000000000c0",
  fillPrice: 100002.5,
  fillQuantity: 100,
  feeUsd: 5.0,
  slippageTicks: 1,
  latencyMs: 340,
  filledAt: "2026-08-04T18:00:01Z",
} satisfies z.input<typeof PaperFillSchema>;
