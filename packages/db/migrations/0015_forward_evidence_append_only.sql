CREATE RULE paper_orders_no_update AS ON UPDATE TO "paper_orders" DO INSTEAD NOTHING;
CREATE RULE paper_fills_no_update AS ON UPDATE TO "paper_fills" DO INSTEAD NOTHING;
CREATE RULE forward_equity_points_no_update AS ON UPDATE TO "forward_equity_points" DO INSTEAD NOTHING;
