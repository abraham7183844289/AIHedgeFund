-- CLAUDE.md section 19: "Preserve a tamper-evident audit trail."
-- CLAUDE.md section 9.4: "Audit tables are append-only through the application."
--
-- packages/db/src/audit.ts is that application-level boundary. This
-- migration backs it with a real database-level guarantee: any UPDATE or
-- DELETE against audit_events silently does nothing, so even a bug or a
-- direct psql session cannot alter or remove an existing audit row.
CREATE RULE audit_events_no_update AS
	ON UPDATE TO "audit_events" DO INSTEAD NOTHING;
--> statement-breakpoint
CREATE RULE audit_events_no_delete AS
	ON DELETE TO "audit_events" DO INSTEAD NOTHING;
