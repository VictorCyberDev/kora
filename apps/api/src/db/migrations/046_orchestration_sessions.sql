-- Durable Plan -> Build/Improve handoff. These records coordinate existing
-- Krevstudio studios; they never grant an AI worker direct provider access.
CREATE TABLE IF NOT EXISTS orchestration_runs (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users(id),
  mode text NOT NULL CHECK (mode IN ('BUILD','IMPROVE')),
  objective text NOT NULL CHECK (char_length(objective) BETWEEN 3 AND 500),
  objective_kind text NOT NULL CHECK (char_length(objective_kind) BETWEEN 2 AND 80),
  plan jsonb NOT NULL,
  state text NOT NULL CHECK (state IN ('ACTIVE','BLOCKED','CANCELLED','COMPLETED')),
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 120),
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, idempotency_key),
  UNIQUE (id, org_id),
  CONSTRAINT orchestration_run_cancelled_state CHECK (
    (state = 'CANCELLED' AND cancelled_at IS NOT NULL)
    OR (state <> 'CANCELLED' AND cancelled_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS orchestration_runs_site_time_idx
  ON orchestration_runs(site_id, created_at DESC);

CREATE TABLE IF NOT EXISTS orchestration_tasks (
  id uuid PRIMARY KEY,
  run_id uuid NOT NULL,
  org_id uuid NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 240),
  capability text NOT NULL CHECK (char_length(capability) BETWEEN 2 AND 120),
  route text NOT NULL CHECK (char_length(route) BETWEEN 2 AND 80),
  state text NOT NULL CHECK (state IN ('READY','BLOCKED','OWNER_REVIEW','COMPLETED','FAILED','CANCELLED')),
  approval_required boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 10),
  last_error text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orchestration_tasks_run_org_fk FOREIGN KEY (run_id, org_id)
    REFERENCES orchestration_runs(id, org_id) ON DELETE CASCADE,
  UNIQUE (run_id, position)
);
CREATE INDEX IF NOT EXISTS orchestration_tasks_run_idx
  ON orchestration_tasks(run_id, position);

CREATE TABLE IF NOT EXISTS orchestration_events (
  id uuid PRIMARY KEY,
  run_id uuid NOT NULL,
  org_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('RUN_STARTED','RUN_BLOCKED','RUN_CANCELLED','TASK_RETRIED')),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orchestration_events_run_org_fk FOREIGN KEY (run_id, org_id)
    REFERENCES orchestration_runs(id, org_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS orchestration_events_run_time_idx
  ON orchestration_events(run_id, occurred_at, id);

DROP TRIGGER IF EXISTS orchestration_events_immutable ON orchestration_events;
CREATE TRIGGER orchestration_events_immutable
  BEFORE UPDATE OR DELETE ON orchestration_events
  FOR EACH ROW EXECUTE FUNCTION kora_immutable_rows();
