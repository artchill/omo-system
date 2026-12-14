-- 名單階段, following W+: 一般 lead, 有效 active, 預約 booked, 試課 trial,
-- 成交 won, 結案 closed. The W+ sync keeps it in step for W+ leads.
ALTER TABLE leads ADD COLUMN stage TEXT NOT NULL DEFAULT 'lead'
  CHECK (stage IN ('lead', 'active', 'booked', 'trial', 'won', 'closed'));
CREATE INDEX leads_stage ON leads (stage);

-- Before stages existed the sync archived leads W+ had closed. They are now
-- the 結案 stage instead, visible when that stage is chosen. A lead someone
-- archived by hand in OMO stays archived.
UPDATE leads SET archived_at = NULL, stage = 'closed'
 WHERE wplus_id IS NOT NULL
   AND archived_at IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.lead_id = leads.id AND a.action = 'archive');
