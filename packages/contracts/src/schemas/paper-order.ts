import { z } from "zod";
import {
  ForwardDeploymentIdSchema,
  ForwardSignalIdSchema,
  PaperOrderIdSchema,
  StrategyVersionIdSchema,
} from "../ids.js";

export const PAPER_ORDER_SCHEMA_VERSION = "1.0.0";

/**
 * No dedicated schema exists in the spec (section 7.8 names `PaperOrder[]`
 * as a required output; DB table `paper_orders`, no columns given). Designed
 * from the forward-signal payload fields it originates from (price,
 * quantityModel, stopPrice, targetPrice) and the order-lifecycle event
 * types listed for the Forward Test Monitor (section 15.9: signal received,
 * signal rejected, paper order created, fill, stop/target, ...).
 */
export const PaperOrderStatusSchema = z.enum(["PENDING", "FILLED", "REJECTED", "CANCELLED"]);
export type PaperOrderStatus = z.infer<typeof PaperOrderStatusSchema>;

export const PaperOrderSchema = z.object({
  schemaVersion: z.literal(PAPER_ORDER_SCHEMA_VERSION),
  paperOrderId: PaperOrderIdSchema,
  forwardDeploymentId: ForwardDeploymentIdSchema,
  strategyVersionId: StrategyVersionIdSchema,
  forwardSignalId: ForwardSignalIdSchema,
  side: z.enum(["LONG", "SHORT", "FLAT"]),
  orderType: z.enum(["market", "stop", "limit"]),
  quantityModel: z.enum(["fixed", "cash", "percent_of_equity"]),
  quantity: z.number().positive(),
  requestedPrice: z.number().positive(),
  stopPrice: z.number().positive().nullable(),
  targetPrice: z.number().positive().nullable(),
  status: PaperOrderStatusSchema,
  rejectionReason: z.string().min(1).optional(),
  createdAt: z.string().datetime(),
});

export type PaperOrder = z.infer<typeof PaperOrderSchema>;

export const examplePaperOrder = {
  schemaVersion: PAPER_ORDER_SCHEMA_VERSION,
  paperOrderId: "018f4b3a-6e3a-7c4e-9b1a-0000000000c0",
  forwardDeploymentId: "018f4b3a-6e3a-7c4e-9b1a-0000000000b1",
  strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000030",
  forwardSignalId: "018f4b3a-6e3a-7c4e-9b1a-0000000000b0",
  side: "LONG",
  orderType: "market",
  quantityModel: "percent_of_equity",
  quantity: 100,
  requestedPrice: 100000.0,
  stopPrice: 98000.0,
  targetPrice: 104000.0,
  status: "FILLED",
  createdAt: "2026-08-04T18:00:01Z",
} satisfies z.input<typeof PaperOrderSchema>;
