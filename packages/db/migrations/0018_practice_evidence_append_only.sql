CREATE RULE practice_runs_no_update AS ON UPDATE TO "practice_runs" DO INSTEAD NOTHING;
CREATE RULE prompt_promotions_no_update AS ON UPDATE TO "prompt_promotions" DO INSTEAD NOTHING;
