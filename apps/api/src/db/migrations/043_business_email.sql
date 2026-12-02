-- Release D professional email. Provider secrets and temporary passwords are
-- never stored. Every tenant and mailbox remains scoped to one organization/site.
CREATE TABLE IF NOT EXISTS business_email_tenants (
  id uuid PRIMARY KEY,
  site_id uuid NOT NULL,
  org_id uuid NOT NULL REFERENCES organizations(id),
  domain_id uuid NOT NULL REFERENCES domains(id),
  domain text NOT NULL,
  provider text NOT NULL,
  provider_org_id text,
  state text NOT NULL CHECK (state IN ('PROVISIONING','DNS_REQUIRED','ACTIVE','SUSPENDED','CANCELLED','FAILED')),
  last_error text,
  last_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, domain_id),
  CONSTRAINT business_email_tenants_site_org_fk FOREIGN KEY (site_id, org_id) REFERENCES sites(id, org_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS business_email_tenants_org_idx ON business_email_tenants(org_id, state, created_at DESC);

CREATE TABLE IF NOT EXISTS business_mailboxes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES business_email_tenants(id) ON DELETE CASCADE,
  site_id uuid NOT NULL,
  org_id uuid NOT NULL REFERENCES organizations(id),
  address text NOT NULL CHECK (address = lower(address) AND address ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9.-]+$'),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  provider_account_id text NOT NULL,
  provider_user_id text,
  state text NOT NULL CHECK (state IN ('ACTIVE','SUSPENDED','CANCELLED','FAILED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, address),
  CONSTRAINT business_mailboxes_site_org_fk FOREIGN KEY (site_id, org_id) REFERENCES sites(id, org_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS business_mailboxes_site_idx ON business_mailboxes(site_id, state, created_at DESC);

CREATE TABLE IF NOT EXISTS business_email_events (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES business_email_tenants(id) ON DELETE CASCADE,
  mailbox_id uuid REFERENCES business_mailboxes(id) ON DELETE CASCADE,
  kind text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid REFERENCES users(id),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS business_email_events_tenant_idx ON business_email_events(tenant_id, occurred_at DESC);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='business_email_events_immutable') THEN
    CREATE TRIGGER business_email_events_immutable BEFORE UPDATE OR DELETE ON business_email_events FOR EACH ROW EXECUTE FUNCTION kora_immutable_rows();
  END IF;
END $$;
