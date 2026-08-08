import { integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { strategyVersions } from "./strategy.js";
import { forwardSignalEventTypeEnum, forwardTestStateEnum, paperOrderStatusEnum, signalEventStatusEnum } from "./enums.js";

/**
 * `quantityModel` (fixed/cash/percent_of_equity) has no dedicated named
 * Zod schema in @arf-os/contracts -- it's an inline `z.enum([...])` on
 * both ForwardSignalSchema and PaperOrderSchema, so there's nothing to
 * single-source from the way the other enums here are. Same precedent
 * as `membershipRoleEnum` (schema/enums.ts): a plain literal array.
 */
export const quantityModelEnum = pgEnum("quantity_model", ["fixed", "cash", "percent_of_equity"]);

/**
 * CLAUDE.md section 16.2: "A deployment records: fill-model version,
 * latency model, slippage model, fees, quantity model, stop and target
 * rules... Do not edit a running deployment's model. Create a new
 * deployment." The four `*ModelVersion` columns exist specifically so
 * that rule is a real, checkable fact (a new deployment row, not a
 * mutated one) rather than a convention. `webhookToken` is the spec
 * section 13.6 "high-entropy deployment-specific endpoint token" --
 * generated once at creation, never rotated in place (rotation means a
 * new deployment, same as any other model change).
 *
 * Spec section 7.8's `ForwardTestPlan` and `HealthSnapshot[]` are
 * deliberately not separate tables this phase -- see
 * @arf-os/paper-engine's README "Known limitations": a plan's fields
 * (symbol, timeframe, quantity model, cost models) are exactly the
 * deployment's own manifest fields, and there's no time-series health
 * history yet, only the deployment's own current heartbeat/status.
 */
export const forwardDeployments = pgTable(
  "forward_deployments",
  {
    id: uuid("id").primaryKey(),
    strategyVersionId: uuid("strategy_version_id")
      .notNull()
      .references(() => strategyVersions.id, { onDelete: "cascade" }),
    status: forwardTestStateEnum("status").notNull().default("PLANNED"),
    symbol: text("symbol").notNull(),
    timeframe: text("timeframe").notNull(),
    webhookToken: text("webhook_token").notNull(),
    alertConfigHash: text("alert_config_hash").notNull(),
    initialCapital: numeric("initial_capital", { precision: 20, scale: 8 }).notNull(),
    quantityModel: quantityModelEnum("quantity_model").notNull(),
    /**
     * The single sizing parameter `quantityModel` needs, interpreted per
     * model: `fixed` -> absolute unit quantity, `cash` -> USD amount to
     * spend, `percent_of_equity` -> fraction of current equity (0-1). One
     * column rather than three nullable ones, since exactly one
     * interpretation ever applies to a given deployment -- see
     * @arf-os/paper-engine's `deriveQuantity`.
     */
    quantityValue: numeric("quantity_value", { precision: 20, scale: 8 }).notNull(),
    fillModelVersion: text("fill_model_version").notNull(),
    latencyModelVersion: text("latency_model_version").notNull(),
    slippageModelVersion: text("slippage_model_version").notNull(),
    feeModelVersion: text("fee_model_version").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }),
    lastSignalAt: timestamp("last_signal_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("forward_deployments_webhook_token_idx").on(table.webhookToken)],
);

/**
 * CLAUDE.md section 16.1: store the raw *safe* payload (already
 * Zod-validated before this row is written -- never raw untrusted
 * request bytes), calculate the idempotency key, enqueue processing.
 * `idempotencyKey` is the spec section 13.7 formula
 * (sha256(deploymentId + strategyVersionId + eventType + barTime +
 * orderId)), computed by the webhook route -- unique so a duplicate
 * insert attempt is the actual mechanism behind "return 200
 * already_processed", not an extra SELECT-then-check race.
 */
export const signalEvents = pgTable(
  "signal_events",
  {
    id: uuid("id").primaryKey(),
    forwardDeploymentId: uuid("forward_deployment_id")
      .notNull()
      .references(() => forwardDeployments.id, { onDelete: "cascade" }),
    eventType: forwardSignalEventTypeEnum("event_type").notNull(),
    eventId: text("event_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: signalEventStatusEnum("status").notNull().default("RECEIVED"),
    rejectionReason: text("rejection_reason"),
    rawPayload: jsonb("raw_payload").notNull(),
    barTime: timestamp("bar_time", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("signal_events_idempotency_key_idx").on(table.idempotencyKey)],
);

/** Mirrors @arf-os/contracts' PaperOrderSchema field-for-field. */
export const paperOrders = pgTable("paper_orders", {
  id: uuid("id").primaryKey(),
  forwardDeploymentId: uuid("forward_deployment_id")
    .notNull()
    .references(() => forwardDeployments.id, { onDelete: "cascade" }),
  strategyVersionId: uuid("strategy_version_id")
    .notNull()
    .references(() => strategyVersions.id, { onDelete: "cascade" }),
  signalEventId: uuid("signal_event_id")
    .notNull()
    .references(() => signalEvents.id, { onDelete: "cascade" }),
  side: text("side").notNull(),
  orderType: text("order_type").notNull(),
  quantityModel: quantityModelEnum("quantity_model").notNull(),
  quantity: numeric("quantity", { precision: 20, scale: 8 }).notNull(),
  requestedPrice: numeric("requested_price", { precision: 20, scale: 8 }).notNull(),
  stopPrice: numeric("stop_price", { precision: 20, scale: 8 }),
  targetPrice: numeric("target_price", { precision: 20, scale: 8 }),
  status: paperOrderStatusEnum("status").notNull(),
  rejectionReason: text("rejection_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Mirrors @arf-os/contracts' PaperFillSchema field-for-field. */
export const paperFills = pgTable("paper_fills", {
  id: uuid("id").primaryKey(),
  paperOrderId: uuid("paper_order_id")
    .notNull()
    .references(() => paperOrders.id, { onDelete: "cascade" }),
  fillPrice: numeric("fill_price", { precision: 20, scale: 8 }).notNull(),
  fillQuantity: numeric("fill_quantity", { precision: 20, scale: 8 }).notNull(),
  feeUsd: numeric("fee_usd", { precision: 20, scale: 8 }).notNull(),
  slippageTicks: numeric("slippage_ticks", { precision: 20, scale: 8 }).notNull(),
  latencyMs: integer("latency_ms").notNull(),
  filledAt: timestamp("filled_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Same shape as testing.ts's equityPoints, scoped to a forward deployment instead of a backtest run. */
export const forwardEquityPoints = pgTable("forward_equity_points", {
  id: uuid("id").primaryKey(),
  forwardDeploymentId: uuid("forward_deployment_id")
    .notNull()
    .references(() => forwardDeployments.id, { onDelete: "cascade" }),
  barTime: timestamp("bar_time", { withTimezone: true }).notNull(),
  equityValue: numeric("equity_value", { precision: 20, scale: 8 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
