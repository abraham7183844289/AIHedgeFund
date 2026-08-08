-- agent_runs and handoffs are historical records of what an agent actually
-- did and handed off — same append-only reasoning as migrations 0001/0003/
-- 0006. UPDATE only, not DELETE: both cascade from other tables
-- (agent_runs from research_tasks; handoffs from campaigns/strategies/
-- strategy_versions/research_tasks), so a DELETE-blocking rule would break
-- the organisation-purge cascade the same way it did in 0003/0006.
--
-- prompt_versions and idea_cards are deliberately NOT made append-only
-- here: prompt_versions' whole design is status promotion (DRAFT ->
-- CHALLENGER -> APPROVED/DEPRECATED, spec section 11.2) via UPDATE, and
-- idea_cards has no CLAUDE.md rule demanding immutability the way tested
-- strategy versions or the audit trail do.
CREATE RULE agent_runs_no_update AS
	ON UPDATE TO "agent_runs" DO INSTEAD NOTHING;
--> statement-breakpoint
CREATE RULE handoffs_no_update AS
	ON UPDATE TO "handoffs" DO INSTEAD NOTHING;
