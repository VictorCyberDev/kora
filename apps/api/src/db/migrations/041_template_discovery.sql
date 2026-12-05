-- Release B template discovery memory. State is scoped to both membership and
-- organisation so agency users cannot leak favourites or viewing behaviour
-- between clients. Template updates never rewrite an existing website.
CREATE TABLE IF NOT EXISTS template_discovery_state (
  org_id uuid NOT NULL,
  user_id uuid NOT NULL,
  template_id text NOT NULL CHECK (template_id ~ '^krev-[a-z0-9-]{4,80}$'),
  template_version text NOT NULL CHECK (template_version ~ '^\d+\.\d+\.\d+$'),
  favorite boolean NOT NULL DEFAULT false,
  view_count integer NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  selected_count integer NOT NULL DEFAULT 0 CHECK (selected_count >= 0),
  last_viewed_at timestamptz,
  last_selected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id, template_id),
  FOREIGN KEY (org_id, user_id)
    REFERENCES organization_memberships(org_id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS template_discovery_recent_idx
  ON template_discovery_state(org_id, user_id, last_viewed_at DESC)
  WHERE last_viewed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS template_discovery_favorite_idx
  ON template_discovery_state(org_id, user_id, updated_at DESC)
  WHERE favorite = true;
