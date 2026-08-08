ALTER TABLE "strategy_lineage" DROP CONSTRAINT "strategy_lineage_parent_version_id_strategy_versions_id_fk";
--> statement-breakpoint
ALTER TABLE "strategy_lineage" ADD CONSTRAINT "strategy_lineage_parent_version_id_strategy_versions_id_fk" FOREIGN KEY ("parent_version_id") REFERENCES "public"."strategy_versions"("id") ON DELETE cascade ON UPDATE no action;