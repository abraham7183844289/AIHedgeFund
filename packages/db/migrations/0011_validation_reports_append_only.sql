-- validation_reports is a historical evidence record -- CLAUDE.md
-- section 3.4/3.7: a validator's verdict must be tamper-evident, the
-- same reasoning as audit_events/strategy_versions/backtest evidence.
-- UPDATE only, not DELETE: it cascades from strategy_versions, so
-- blocking DELETE too would break the organisation-purge cascade (the
-- same mistake migrations 0003/0006/0008 already made and fixed).
CREATE RULE validation_reports_no_update AS
	ON UPDATE TO "validation_reports" DO INSTEAD NOTHING;
