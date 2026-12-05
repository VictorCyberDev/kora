-- Owner review is an explicit terminal action. A run cannot become complete
-- merely because an agent or worker reports success.
ALTER TABLE orchestration_events DROP CONSTRAINT IF EXISTS orchestration_events_kind_check;
ALTER TABLE orchestration_events ADD CONSTRAINT orchestration_events_kind_check CHECK (kind IN (
  'RUN_STARTED','RUN_BLOCKED','RUN_CANCELLED','RUN_COMPLETED','TASK_RETRIED',
  'TASK_EVIDENCE_ACCEPTED','TASK_OWNER_APPROVED'
));
