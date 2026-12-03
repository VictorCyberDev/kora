-- Paid registrar orders. A verified customer payment and explicit owner approval are
-- required before the registrar can be called. REGISTERING is intentionally not
-- auto-retried after an unknown provider outcome; an operator must reconcile it.
CREATE TABLE IF NOT EXISTS domain_orders (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations(id),
  site_id uuid NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  domain_id uuid REFERENCES domains(id) ON DELETE SET NULL,
  hostname text NOT NULL CHECK (hostname ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'),
  provider text NOT NULL,
  state text NOT NULL CHECK (state IN ('PAYMENT_PENDING','PAYMENT_VERIFIED','REGISTERING','DNS_REQUIRED','FAILED')),
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  payment_provider text NOT NULL,
  payment_reference text NOT NULL UNIQUE,
  payment_verified_at timestamptz,
  approved_by uuid NOT NULL REFERENCES users(id),
  approved_at timestamptz NOT NULL,
  registrar_reference text,
  failure_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT domain_orders_site_org_fk FOREIGN KEY (site_id, org_id) REFERENCES sites(id, org_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS domain_orders_site_idx ON domain_orders(site_id, created_at DESC);

CREATE TABLE IF NOT EXISTS domain_order_events (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES domain_orders(id) ON DELETE CASCADE,
  kind text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS domain_order_events_immutable ON domain_order_events;
CREATE TRIGGER domain_order_events_immutable BEFORE UPDATE OR DELETE ON domain_order_events FOR EACH ROW EXECUTE FUNCTION kora_immutable_rows();
