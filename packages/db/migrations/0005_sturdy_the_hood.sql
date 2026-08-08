CREATE TABLE "workflow_transitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"strategy_version_id" uuid NOT NULL,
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
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workflow_transitions" ADD CONSTRAINT "workflow_transitions_strategy_version_id_strategy_versions_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;