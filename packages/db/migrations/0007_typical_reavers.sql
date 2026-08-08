CREATE TYPE "public"."prompt_status" AS ENUM('DRAFT', 'CHALLENGER', 'APPROVED', 'DEPRECATED');--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"research_task_id" uuid NOT NULL,
	"role" "agent_role" NOT NULL,
	"prompt_version_id" uuid NOT NULL,
	"status" "agent_output_status" NOT NULL,
	"payload" jsonb,
	"summary" text NOT NULL,
	"assumptions" text[] DEFAULT '{}' NOT NULL,
	"unknowns" text[] DEFAULT '{}' NOT NULL,
	"confidence" numeric(4, 3),
	"sources" jsonb,
	"rejected_alternatives" text[] DEFAULT '{}' NOT NULL,
	"blocked_reason" text,
	"cost_usd" numeric(10, 4) DEFAULT '0' NOT NULL,
	"tokens_used" integer DEFAULT 0 NOT NULL,
	"raw_provider_output_object_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "handoffs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"strategy_id" uuid,
	"strategy_version_id" uuid,
	"from_agent_role" "agent_role" NOT NULL,
	"from_agent_run_id" uuid NOT NULL,
	"prompt_version_id" uuid NOT NULL,
	"to_role" "agent_role" NOT NULL,
	"research_task_id" uuid NOT NULL,
	"status" "agent_output_status" NOT NULL,
	"summary" text NOT NULL,
	"assumptions" text[] DEFAULT '{}' NOT NULL,
	"unknowns" text[] DEFAULT '{}' NOT NULL,
	"risk_flags" text[] DEFAULT '{}' NOT NULL,
	"artefact_ids" uuid[] DEFAULT '{}' NOT NULL,
	"evidence_ids" uuid[] DEFAULT '{}' NOT NULL,
	"requested_action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idea_cards" (
	"id" uuid PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"created_by_agent_run_id" uuid,
	"title" text NOT NULL,
	"hypothesis" text NOT NULL,
	"source_summary" text NOT NULL,
	"source_links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"market_mechanism" text NOT NULL,
	"expected_direction" text NOT NULL,
	"target_assets" text[] NOT NULL,
	"target_timeframes" text[] NOT NULL,
	"expected_regime" text NOT NULL,
	"failure_regime" text NOT NULL,
	"required_inputs" text[] DEFAULT '{}' NOT NULL,
	"pine_feasibility" text NOT NULL,
	"expected_trade_frequency" text NOT NULL,
	"cheapest_falsification_test" text NOT NULL,
	"novelty_score" numeric(3, 2) NOT NULL,
	"evidence_strength" text NOT NULL,
	"similar_internal_strategies" text[] DEFAULT '{}' NOT NULL,
	"risks" text[] DEFAULT '{}' NOT NULL,
	"recommendation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prompt_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"role" "agent_role" NOT NULL,
	"semantic_version" text NOT NULL,
	"content_hash" text NOT NULL,
	"prompt_text" text NOT NULL,
	"status" "prompt_status" DEFAULT 'DRAFT' NOT NULL,
	"benchmark_score" numeric(7, 4),
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_research_task_id_research_tasks_id_fk" FOREIGN KEY ("research_task_id") REFERENCES "public"."research_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_prompt_version_id_prompt_versions_id_fk" FOREIGN KEY ("prompt_version_id") REFERENCES "public"."prompt_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handoffs" ADD CONSTRAINT "handoffs_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handoffs" ADD CONSTRAINT "handoffs_strategy_id_strategies_id_fk" FOREIGN KEY ("strategy_id") REFERENCES "public"."strategies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handoffs" ADD CONSTRAINT "handoffs_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handoffs" ADD CONSTRAINT "handoffs_from_agent_run_id_agent_runs_id_fk" FOREIGN KEY ("from_agent_run_id") REFERENCES "public"."agent_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handoffs" ADD CONSTRAINT "handoffs_prompt_version_id_prompt_versions_id_fk" FOREIGN KEY ("prompt_version_id") REFERENCES "public"."prompt_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handoffs" ADD CONSTRAINT "handoffs_research_task_id_research_tasks_id_fk" FOREIGN KEY ("research_task_id") REFERENCES "public"."research_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_cards" ADD CONSTRAINT "idea_cards_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_cards" ADD CONSTRAINT "idea_cards_created_by_agent_run_id_agent_runs_id_fk" FOREIGN KEY ("created_by_agent_run_id") REFERENCES "public"."agent_runs"("id") ON DELETE no action ON UPDATE no action;