-- Business Memory authority and version history. Suggestions and imported or
-- inferred values remain explicitly unverified until an owner confirms them.
ALTER TABLE business_memory
  ADD COLUMN IF NOT EXISTS provenance text,
  ADD COLUMN IF NOT EXISTS verification_status text,
  ADD COLUMN IF NOT EXISTS use_in_generation boolean,
  ADD COLUMN IF NOT EXISTS version integer,
  ADD COLUMN IF NOT EXISTS supersedes_id uuid REFERENCES business_memory(id),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

UPDATE business_memory
SET provenance = CASE
      WHEN source = 'OWNER' THEN 'USER_CONFIRMED'
      WHEN kind = 'OUTCOME' THEN 'OBSERVED_SYSTEM'
      ELSE 'UNVERIFIED'
    END,
    verification_status = CASE
      WHEN source = 'OWNER' OR kind = 'OUTCOME' THEN 'CONFIRMED'
      ELSE 'UNVERIFIED'
    END,
    use_in_generation = CASE
      WHEN source = 'OWNER' OR kind = 'OUTCOME' THEN true
      ELSE false
    END,
    version = 1,
    updated_at = COALESCE(created_at, now())
WHERE provenance IS NULL
   OR verification_status IS NULL
   OR use_in_generation IS NULL
   OR version IS NULL
   OR updated_at IS NULL;

ALTER TABLE business_memory
  ALTER COLUMN provenance SET DEFAULT 'UNVERIFIED',
  ALTER COLUMN provenance SET NOT NULL,
  ALTER COLUMN verification_status SET DEFAULT 'UNVERIFIED',
  ALTER COLUMN verification_status SET NOT NULL,
  ALTER COLUMN use_in_generation SET DEFAULT false,
  ALTER COLUMN use_in_generation SET NOT NULL,
  ALTER COLUMN version SET DEFAULT 1,
  ALTER COLUMN version SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT now(),
  ALTER COLUMN updated_at SET NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_memory_provenance_check') THEN
    ALTER TABLE business_memory ADD CONSTRAINT business_memory_provenance_check
      CHECK (provenance IN ('USER_CONFIRMED','IMPORTED','AI_SUGGESTION','INFERRED','OBSERVED_SYSTEM','UNVERIFIED'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_memory_verification_check') THEN
    ALTER TABLE business_memory ADD CONSTRAINT business_memory_verification_check
      CHECK (verification_status IN ('CONFIRMED','UNVERIFIED','REJECTED'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_memory_version_check') THEN
    ALTER TABLE business_memory ADD CONSTRAINT business_memory_version_check CHECK (version > 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS business_memory_history_idx
  ON business_memory(site_id, key, version DESC);
