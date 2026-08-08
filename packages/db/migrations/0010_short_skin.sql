CREATE TABLE "validation_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
	"validator_user_id" uuid NOT NULL,
	"robustness_test_ids" uuid[] DEFAULT '{}' NOT NULL,
	"promotion_recommendation" "promotion_recommendation" NOT NULL,
	"evidence_grade" "evidence_grade" NOT NULL,
	"hard_failures" text[] DEFAULT '{}' NOT NULL,
	"soft_concerns" text[] DEFAULT '{}' NOT NULL,
	"rejection_case" text NOT NULL,
	"unresolved_questions" text[] DEFAULT '{}' NOT NULL,
	"independent_of_creator" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "backtest_runs" ADD COLUMN "triggered_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "validation_reports" ADD CONSTRAINT "validation_reports_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "validation_reports" ADD CONSTRAINT "validation_reports_validator_user_id_users_id_fk" FOREIGN KEY ("validator_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backtest_runs" ADD CONSTRAINT "backtest_runs_triggered_by_user_id_users_id_fk" FOREIGN KEY ("triggered_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;