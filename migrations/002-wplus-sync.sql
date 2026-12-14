-- Leads pulled from the Winning Plus / Kids sales system (W+).
-- wplus_app + wplus_id identify the W+ inquiry, so a sync never adds it twice;
-- wplus_ref is W+'s own display number (WPL-106609 / WKL-7691).
ALTER TABLE leads ADD COLUMN wplus_app TEXT CHECK (wplus_app IN ('plus', 'kids'));
ALTER TABLE leads ADD COLUMN wplus_id INTEGER;
ALTER TABLE leads ADD COLUMN wplus_ref TEXT;
CREATE UNIQUE INDEX leads_wplus ON leads (wplus_app, wplus_id) WHERE wplus_id IS NOT NULL;
