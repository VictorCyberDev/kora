-- Workers report failures through their authoritative job rows. Reconciliation
-- records the accepted failure as an immutable orchestration event so a UI or
-- model cannot pretend that failed work completed.
ALTER TABLE orchestration_events DROP CONSTRAINT IF EXISTS orchestration_events_kind_check;
ALTER TABLE orchestration_events ADD CONSTRAINT orchestration_events_kind_check CHECK (kind IN (
  'RUN_STARTED','RUN_BLOCKED','RUN_CANCELLED','RUN_COMPLETED','TASK_RETRIED',
  'TASK_EVIDENCE_ACCEPTED','TASK_OWNER_APPROVED','TASK_FAILED'
));
