CREATE RULE portfolio_snapshots_no_update AS ON UPDATE TO "portfolio_snapshots" DO INSTEAD NOTHING;
