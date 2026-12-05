-- Orchestration progress is accepted only from authoritative platform rows.
ALTER TABLE orchestration_tasks
  ADD COLUMN IF NOT EXISTS evidence_type text,
  ADD COLUMN IF NOT EXISTS evidence_id text,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orchestration_task_completion_evidence') THEN
    ALTER TABLE orchestration_tasks ADD CONSTRAINT orchestration_task_completion_evidence
      CHECK (
        state <> 'COMPLETED'
        OR (evidence_type IS NOT NULL AND evidence_id IS NOT NULL AND completed_at IS NOT NULL)
      );
  END IF;
END $$;

ALTER TABLE orchestration_events DROP CONSTRAINT IF EXISTS orchestration_events_kind_check;
ALTER TABLE orchestration_events ADD CONSTRAINT orchestration_events_kind_check CHECK (kind IN (
  'RUN_STARTED','RUN_BLOCKED','RUN_CANCELLED','TASK_RETRIED','TASK_EVIDENCE_ACCEPTED'
));
