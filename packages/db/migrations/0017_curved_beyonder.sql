CREATE TYPE "public"."prompt_promotion_decision" AS ENUM('PROMOTED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "benchmark_suites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"role" "agent_role" NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "benchmark_tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"benchmark_suite_id" uuid NOT NULL,
	"name" text NOT NULL,
	"task_input" jsonb NOT NULL,
	"expected_output" jsonb NOT NULL,
	"is_hidden" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "practice_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"benchmark_task_id" uuid NOT NULL,
	"prompt_version_id" uuid NOT NULL,
	"candidate_output" jsonb NOT NULL,
	"score" numeric(5, 4) NOT NULL,
	"matched_fields" text[] DEFAULT '{}' NOT NULL,
	"mismatched_fields" text[] DEFAULT '{}' NOT NULL,
	"run_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prompt_promotions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"role" "agent_role" NOT NULL,
	"challenger_prompt_version_id" uuid NOT NULL,
	"champion_prompt_version_id" uuid,
	"challenger_average_score" numeric(5, 4) NOT NULL,
	"champion_average_score" numeric(5, 4),
	"sample_size" integer NOT NULL,
	"decision" "prompt_promotion_decision" NOT NULL,
	"decided_by_user_id" uuid NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "benchmark_tasks" ADD CONSTRAINT "benchmark_tasks_benchmark_suite_id_benchmark_suites_id_fk" FOREIGN KEY ("benchmark_suite_id") REFERENCES "public"."benchmark_suites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_runs" ADD CONSTRAINT "practice_runs_benchmark_task_id_benchmark_tasks_id_fk" FOREIGN KEY ("benchmark_task_id") REFERENCES "public"."benchmark_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_runs" ADD CONSTRAINT "practice_runs_prompt_version_id_prompt_versions_id_fk" FOREIGN KEY ("prompt_version_id") REFERENCES "public"."prompt_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_promotions" ADD CONSTRAINT "prompt_promotions_challenger_prompt_version_id_prompt_versions_id_fk" FOREIGN KEY ("challenger_prompt_version_id") REFERENCES "public"."prompt_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_promotions" ADD CONSTRAINT "prompt_promotions_champion_prompt_version_id_prompt_versions_id_fk" FOREIGN KEY ("champion_prompt_version_id") REFERENCES "public"."prompt_versions"("id") ON DELETE no action ON UPDATE no action;