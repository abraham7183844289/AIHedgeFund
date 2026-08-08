CREATE TYPE "public"."forward_signal_event_type" AS ENUM('ENTRY_LONG', 'ENTRY_SHORT', 'EXIT_LONG', 'EXIT_SHORT', 'FLATTEN');--> statement-breakpoint
CREATE TYPE "public"."forward_test_state" AS ENUM('PLANNED', 'CONFIGURING', 'ACTIVE', 'PAUSED', 'DEGRADED', 'COMPLETED', 'FAILED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."paper_order_status" AS ENUM('PENDING', 'FILLED', 'REJECTED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."signal_event_status" AS ENUM('RECEIVED', 'REJECTED', 'PROCESSED');--> statement-breakpoint
CREATE TYPE "public"."quantity_model" AS ENUM('fixed', 'cash', 'percent_of_equity');--> statement-breakpoint
CREATE TABLE "forward_deployments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"status" "forward_test_state" DEFAULT 'PLANNED' NOT NULL,
	"symbol" text NOT NULL,
	"timeframe" text NOT NULL,
	"webhook_token" text NOT NULL,
	"alert_config_hash" text NOT NULL,
	"initial_capital" numeric(20, 8) NOT NULL,
	"quantity_model" "quantity_model" NOT NULL,
	"fill_model_version" text NOT NULL,
	"latency_model_version" text NOT NULL,
	"slippage_model_version" text NOT NULL,
	"fee_model_version" text NOT NULL,
	"started_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"last_heartbeat_at" timestamp with time zone,
	"last_signal_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "forward_equity_points" (
	"id" uuid PRIMARY KEY NOT NULL,
	"forward_deployment_id" uuid NOT NULL,
	"bar_time" timestamp with time zone NOT NULL,
	"equity_value" numeric(20, 8) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_fills" (
	"id" uuid PRIMARY KEY NOT NULL,
	"paper_order_id" uuid NOT NULL,
	"fill_price" numeric(20, 8) NOT NULL,
	"fill_quantity" numeric(20, 8) NOT NULL,
	"fee_usd" numeric(20, 8) NOT NULL,
	"slippage_ticks" numeric(20, 8) NOT NULL,
	"latency_ms" integer NOT NULL,
	"filled_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"forward_deployment_id" uuid NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"signal_event_id" uuid NOT NULL,
	"side" text NOT NULL,
	"order_type" text NOT NULL,
	"quantity_model" "quantity_model" NOT NULL,
	"quantity" numeric(20, 8) NOT NULL,
	"requested_price" numeric(20, 8) NOT NULL,
	"stop_price" numeric(20, 8),
	"target_price" numeric(20, 8),
	"status" "paper_order_status" NOT NULL,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signal_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"forward_deployment_id" uuid NOT NULL,
	"event_type" "forward_signal_event_type" NOT NULL,
	"event_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" "signal_event_status" DEFAULT 'RECEIVED' NOT NULL,
	"rejection_reason" text,
	"raw_payload" jsonb NOT NULL,
	"bar_time" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forward_deployments" ADD CONSTRAINT "forward_deployments_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forward_equity_points" ADD CONSTRAINT "forward_equity_points_forward_deployment_id_forward_deployments_id_fk" FOREIGN KEY ("forward_deployment_id") REFERENCES "public"."forward_deployments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_fills" ADD CONSTRAINT "paper_fills_paper_order_id_paper_orders_id_fk" FOREIGN KEY ("paper_order_id") REFERENCES "public"."paper_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_orders" ADD CONSTRAINT "paper_orders_forward_deployment_id_forward_deployments_id_fk" FOREIGN KEY ("forward_deployment_id") REFERENCES "public"."forward_deployments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_orders" ADD CONSTRAINT "paper_orders_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_orders" ADD CONSTRAINT "paper_orders_signal_event_id_signal_events_id_fk" FOREIGN KEY ("signal_event_id") REFERENCES "public"."signal_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signal_events" ADD CONSTRAINT "signal_events_forward_deployment_id_forward_deployments_id_fk" FOREIGN KEY ("forward_deployment_id") REFERENCES "public"."forward_deployments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "forward_deployments_webhook_token_idx" ON "forward_deployments" USING btree ("webhook_token");--> statement-breakpoint
CREATE UNIQUE INDEX "signal_events_idempotency_key_idx" ON "signal_events" USING btree ("idempotency_key");