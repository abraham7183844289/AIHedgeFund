CREATE TYPE "public"."agent_output_status" AS ENUM('COMPLETE', 'BLOCKED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."agent_role" AS ENUM('CHIEF_RESEARCH_ORCHESTRATOR', 'IDEA_SCOUT', 'INDICATOR_RESEARCHER', 'STRATEGY_ARCHITECT', 'PINE_ENGINEER', 'BACKTEST_ENGINEER', 'ROBUSTNESS_VALIDATOR', 'FORWARD_TEST_OPERATOR', 'STRATEGY_JUDGE', 'DATA_INTEGRITY_ANALYST', 'PORTFOLIO_RESEARCHER');--> statement-breakpoint
CREATE TYPE "public"."approval_status" AS ENUM('RESEARCH_APPROVED', 'PAPER_APPROVED', 'LIVE_CANDIDATE', 'LIVE_APPROVED', 'REJECTED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."artefact_kind" AS ENUM('SOURCE', 'MANIFEST', 'BACKTEST_REPORT', 'TRADINGVIEW_VERIFICATION', 'VALIDATION_REPORT', 'FORWARD_REPORT', 'DECISION_MEMO');--> statement-breakpoint
CREATE TYPE "public"."committee_decision_outcome" AS ENUM('REJECT', 'REWORK_WITH_NEW_VERSION', 'PAPER_APPROVED');--> statement-breakpoint
CREATE TYPE "public"."evidence_grade" AS ENUM('A', 'B', 'C', 'D', 'F');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('QUEUED', 'RUNNING', 'WAITING_EXTERNAL', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_TERMINAL', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."membership_role" AS ENUM('OWNER', 'ADMIN', 'MEMBER');--> statement-breakpoint
CREATE TYPE "public"."metric_name" AS ENUM('CLOSED_TRADE_COUNT', 'GROSS_PROFIT', 'GROSS_LOSS', 'NET_PROFIT', 'PROFIT_FACTOR', 'WIN_RATE', 'AVG_WIN', 'AVG_LOSS', 'PAYOFF_RATIO', 'MAX_DRAWDOWN', 'MAX_DRAWDOWN_PCT', 'LONGEST_LOSING_STREAK', 'AVG_HOLDING_DURATION', 'MONTHLY_RETURN');--> statement-breakpoint
CREATE TYPE "public"."metric_scope_type" AS ENUM('RUN', 'SEGMENT', 'STRATEGY_VERSION', 'SYMBOL', 'PARAMETER_SET', 'FORWARD_DEPLOYMENT', 'PORTFOLIO', 'MONTH');--> statement-breakpoint
CREATE TYPE "public"."parity_status" AS ENUM('PASS', 'WARN', 'FAIL', 'INSUFFICIENT_DATA');--> statement-breakpoint
CREATE TYPE "public"."promotion_recommendation" AS ENUM('REJECT', 'REWORK_WITH_NEW_VERSION', 'PAPER_TEST', 'RESEARCH_APPROVE', 'INSUFFICIENT_EVIDENCE');--> statement-breakpoint
CREATE TYPE "public"."upload_parse_status" AS ENUM('PENDING', 'PARSED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."workflow_state" AS ENUM('CAMPAIGN_BACKLOG', 'IDEA_RESEARCH', 'HYPOTHESIS_DRAFT', 'PINE_DEVELOPMENT', 'TRADINGVIEW_VERIFICATION', 'PAPER_APPROVAL_REVIEW', 'PAPER_APPROVED', 'REJECTED', 'BLOCKED');--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "membership_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organisations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"clerk_org_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clerk_user_id" text NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"name" text NOT NULL,
	"brief" text NOT NULL,
	"allowed_markets" text[] NOT NULL,
	"allowed_symbols" text[] NOT NULL,
	"allowed_timeframes" text[] NOT NULL,
	"budget_usd" numeric(12, 2) NOT NULL,
	"approval_policy_version" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"role" "agent_role" NOT NULL,
	"status" "job_status" NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pine_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"pine_version" integer NOT NULL,
	"source_hash" text NOT NULL,
	"source_object_key" text NOT NULL,
	"manifest_object_key" text,
	"compile_report_object_key" text,
	"generated_by_agent_run_id" uuid,
	"human_reviewed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strategies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strategy_definitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"sdl" jsonb NOT NULL,
	"sdl_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strategy_lineage" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"parent_version_id" uuid,
	"change_category" text NOT NULL,
	"changed_fields" text[] NOT NULL,
	"evidence_ids" uuid[] DEFAULT '{}' NOT NULL,
	"contaminated_dataset_ids" uuid[] DEFAULT '{}' NOT NULL,
	"protected_holdout_assignment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strategy_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_id" uuid NOT NULL,
	"parent_version_id" uuid,
	"version_number" integer NOT NULL,
	"status" "approval_status" NOT NULL,
	"definition_hash" text NOT NULL,
	"pine_source_hash" text,
	"manifest_hash" text,
	"created_by_agent_run_id" uuid,
	"change_reason" text NOT NULL,
	"contaminated_dataset_ids" uuid[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "backtest_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"runner_type" text NOT NULL,
	"runner_version" text NOT NULL,
	"dataset_version_id" text NOT NULL,
	"symbol_id" text NOT NULL,
	"timeframe" text NOT NULL,
	"segment_id" text,
	"parameter_set_id" text NOT NULL,
	"cost_model" jsonb NOT NULL,
	"execution_model" jsonb NOT NULL,
	"status" "job_status" NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"source_hash" text NOT NULL,
	"environment_hash" text NOT NULL,
	"random_seed" integer,
	"error_code" text,
	"artefact_prefix" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drawdown_points" (
	"id" uuid PRIMARY KEY NOT NULL,
	"backtest_run_id" uuid NOT NULL,
	"bar_time" timestamp with time zone NOT NULL,
	"drawdown_value" numeric(20, 8) NOT NULL,
	"drawdown_pct" numeric(7, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "equity_points" (
	"id" uuid PRIMARY KEY NOT NULL,
	"backtest_run_id" uuid NOT NULL,
	"bar_time" timestamp with time zone NOT NULL,
	"equity_value" numeric(20, 8) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "metric_snapshots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"metric_name" "metric_name" NOT NULL,
	"value" numeric(20, 8) NOT NULL,
	"unit" text NOT NULL,
	"calculation_version" text NOT NULL,
	"scope_type" "metric_scope_type" NOT NULL,
	"scope_id" text NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parity_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"backtest_run_id" uuid,
	"status" "parity_status" NOT NULL,
	"closed_trade_count_local" integer NOT NULL,
	"closed_trade_count_reported" integer,
	"net_profit_local" numeric(20, 8) NOT NULL,
	"net_profit_reported" numeric(20, 8),
	"commission_local" numeric(20, 8),
	"commission_reported" numeric(20, 8),
	"max_drawdown_local" numeric(20, 8),
	"max_drawdown_reported" numeric(20, 8),
	"total_return_pct_local" numeric(9, 4),
	"total_return_pct_reported" numeric(9, 4),
	"first_trade_matches" boolean,
	"last_trade_matches" boolean,
	"first_divergence" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY NOT NULL,
	"backtest_run_id" uuid NOT NULL,
	"segment" text,
	"direction" text NOT NULL,
	"entry_time" timestamp with time zone NOT NULL,
	"exit_time" timestamp with time zone,
	"entry_price" numeric(20, 8) NOT NULL,
	"exit_price" numeric(20, 8),
	"quantity" numeric(20, 8) NOT NULL,
	"gross_pnl" numeric(20, 8),
	"fees" numeric(20, 8) DEFAULT '0' NOT NULL,
	"net_pnl" numeric(20, 8),
	"mae" numeric(20, 8),
	"mfe" numeric(20, 8),
	"entry_reason" text,
	"exit_reason" text,
	"runner" text NOT NULL,
	"parity_status" "parity_status",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artefacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "artefact_kind" NOT NULL,
	"object_key" text NOT NULL,
	"checksum" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"strategy_version_id" uuid,
	"backtest_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_uploads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tradingview_verification_id" uuid NOT NULL,
	"file_type" text NOT NULL,
	"checksum" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"object_key" text NOT NULL,
	"uploaded_by_user_id" uuid,
	"parse_status" "upload_parse_status" DEFAULT 'PENDING' NOT NULL,
	"parse_warnings" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tradingview_verifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"pine_hash" text NOT NULL,
	"symbol" text NOT NULL,
	"timeframe" text NOT NULL,
	"settings_snapshot" jsonb NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"prior_state_summary" jsonb,
	"new_state_summary" jsonb,
	"reason" text,
	"trace_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "committee_decisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"outcome" "committee_decision_outcome" NOT NULL,
	"from_state" "workflow_state" NOT NULL,
	"to_state" "workflow_state" NOT NULL,
	"decision" text NOT NULL,
	"reason_codes" text[] NOT NULL,
	"free_text_summary" text NOT NULL,
	"evidence_ids" uuid[] DEFAULT '{}' NOT NULL,
	"policy_version" uuid NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text NOT NULL,
	"human_override" boolean NOT NULL,
	"override_reason" text,
	"conditions" text[] DEFAULT '{}' NOT NULL,
	"review_date" timestamp with time zone,
	"required_evidence" text[] DEFAULT '{}' NOT NULL,
	"signed_acknowledgement" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idempotency_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"actor_id" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_type" text NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"dispatched" boolean DEFAULT false NOT NULL,
	"dispatched_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_tasks" ADD CONSTRAINT "research_tasks_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pine_revisions" ADD CONSTRAINT "pine_revisions_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_definitions" ADD CONSTRAINT "strategy_definitions_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_lineage" ADD CONSTRAINT "strategy_lineage_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_lineage" ADD CONSTRAINT "strategy_lineage_parent_version_id_strategy_versions_id_fk" FOREIGN KEY ("parent_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_versions" ADD CONSTRAINT "strategy_versions_strategy_id_strategies_id_fk" FOREIGN KEY ("strategy_id") REFERENCES "public"."strategies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backtest_runs" ADD CONSTRAINT "backtest_runs_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drawdown_points" ADD CONSTRAINT "drawdown_points_backtest_run_id_backtest_runs_id_fk" FOREIGN KEY ("backtest_run_id") REFERENCES "public"."backtest_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equity_points" ADD CONSTRAINT "equity_points_backtest_run_id_backtest_runs_id_fk" FOREIGN KEY ("backtest_run_id") REFERENCES "public"."backtest_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parity_reports" ADD CONSTRAINT "parity_reports_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parity_reports" ADD CONSTRAINT "parity_reports_backtest_run_id_backtest_runs_id_fk" FOREIGN KEY ("backtest_run_id") REFERENCES "public"."backtest_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_backtest_run_id_backtest_runs_id_fk" FOREIGN KEY ("backtest_run_id") REFERENCES "public"."backtest_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artefacts" ADD CONSTRAINT "artefacts_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artefacts" ADD CONSTRAINT "artefacts_backtest_run_id_backtest_runs_id_fk" FOREIGN KEY ("backtest_run_id") REFERENCES "public"."backtest_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_uploads" ADD CONSTRAINT "report_uploads_tradingview_verification_id_tradingview_verifications_id_fk" FOREIGN KEY ("tradingview_verification_id") REFERENCES "public"."tradingview_verifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_uploads" ADD CONSTRAINT "report_uploads_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tradingview_verifications" ADD CONSTRAINT "tradingview_verifications_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_decisions" ADD CONSTRAINT "committee_decisions_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_org_user_idx" ON "memberships" USING btree ("organisation_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organisations_clerk_org_id_idx" ON "organisations" USING btree ("clerk_org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_clerk_user_id_idx" ON "users" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "artefacts_object_key_idx" ON "artefacts" USING btree ("object_key");--> statement-breakpoint
CREATE UNIQUE INDEX "idempotency_records_key_idx" ON "idempotency_records" USING btree ("key");