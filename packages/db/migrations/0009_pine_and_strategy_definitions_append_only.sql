-- CLAUDE.md section 3.1: "Never mutate a tested strategy version. Any
-- change to any of the following creates a new strategy_versions row:
-- Pine source ... Strategy definition ...". strategy_definitions and
-- pine_revisions are exactly those two artefacts, stored as of Phase 5
-- (schema/strategy.ts) but never given the append-only enforcement
-- strategy_versions/workflow_transitions/agent_runs/handoffs already
-- have — this closes that gap.
--
-- UPDATE only, not DELETE: both tables cascade from strategy_versions
-- (strategy_definitions.strategy_version_id, pine_revisions.strategy_
-- version_id), so a DELETE-blocking rule would break the organisation-
-- purge cascade the same way it did in 0003/0006/0008.
CREATE RULE strategy_definitions_no_update AS
	ON UPDATE TO "strategy_definitions" DO INSTEAD NOTHING;
--> statement-breakpoint
CREATE RULE pine_revisions_no_update AS
	ON UPDATE TO "pine_revisions" DO INSTEAD NOTHING;
