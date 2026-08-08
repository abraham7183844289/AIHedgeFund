-- CLAUDE.md section 10: the workflow engine's transition records are the
-- audit trail of every lifecycle change. Same append-only pattern as
-- migration 0001 (audit_events) and 0003 (strategy_versions) — but, like
-- 0003, UPDATE only, not DELETE.
--
-- workflow_transitions.strategy_version_id has ON DELETE CASCADE from
-- strategy_versions, i.e. this table is a CHILD in the same
-- organisations -> campaigns -> strategies -> strategy_versions -> ...
-- cascade chain migration 0003 already ran into. A DO INSTEAD NOTHING
-- rule on DELETE breaks that cascade at the Postgres referential-integrity
-- level one link further down, not just at strategy_versions itself —
-- confirmed empirically the same way 0003's mistake was caught (running
-- the full test suite before shipping, not assuming). audit_events is
-- safe to block DELETE on because it has no outgoing foreign keys at
-- all — that, not "nothing references it," is what actually made it safe.
CREATE RULE workflow_transitions_no_update AS
	ON UPDATE TO "workflow_transitions" DO INSTEAD NOTHING;
