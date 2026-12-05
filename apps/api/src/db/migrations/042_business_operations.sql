-- Practical small-business selling: owner-managed catalogues plus enquiry-backed
-- booking and order requests. Payment is never inferred from an owner status edit.
CREATE TABLE IF NOT EXISTS catalogue_products (
  id uuid PRIMARY KEY,
  site_id uuid NOT NULL,
  org_id uuid NOT NULL REFERENCES organizations(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 1200),
  price_minor integer CHECK (price_minor IS NULL OR price_minor >= 0),
  currency text NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  payment_url text CHECK (payment_url IS NULL OR payment_url ~ '^https://'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, site_id),
  CONSTRAINT catalogue_products_site_org_fk FOREIGN KEY (site_id, org_id) REFERENCES sites(id, org_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS catalogue_products_site_idx ON catalogue_products(site_id, active, created_at);

CREATE TABLE IF NOT EXISTS booking_services (
  id uuid PRIMARY KEY,
  site_id uuid NOT NULL,
  org_id uuid NOT NULL REFERENCES organizations(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 1200),
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 5 AND 1440),
  price_minor integer CHECK (price_minor IS NULL OR price_minor >= 0),
  deposit_minor integer CHECK (deposit_minor IS NULL OR deposit_minor >= 0),
  currency text NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, site_id),
  CONSTRAINT booking_services_site_org_fk FOREIGN KEY (site_id, org_id) REFERENCES sites(id, org_id) ON DELETE CASCADE,
  CONSTRAINT booking_services_deposit_check CHECK (price_minor IS NULL OR deposit_minor IS NULL OR deposit_minor <= price_minor)
);
CREATE INDEX IF NOT EXISTS booking_services_site_idx ON booking_services(site_id, active, created_at);

CREATE TABLE IF NOT EXISTS booking_requests (
  id uuid PRIMARY KEY,
  site_id uuid NOT NULL,
  org_id uuid NOT NULL REFERENCES organizations(id),
  service_id uuid NOT NULL,
  lead_id uuid NOT NULL,
  requested_at timestamptz,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1200),
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','CONFIRMED','COMPLETED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, site_id),
  CONSTRAINT booking_requests_service_fk FOREIGN KEY (service_id, site_id) REFERENCES booking_services(id, site_id),
  CONSTRAINT booking_requests_lead_fk FOREIGN KEY (lead_id, site_id) REFERENCES leads(id, site_id) ON DELETE CASCADE,
  CONSTRAINT booking_requests_site_org_fk FOREIGN KEY (site_id, org_id) REFERENCES sites(id, org_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS booking_requests_site_status_idx ON booking_requests(site_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS customer_orders (
  id uuid PRIMARY KEY,
  site_id uuid NOT NULL,
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','CONFIRMED','PAYMENT_PENDING','PAID','FULFILLED','CANCELLED')),
  total_minor integer NOT NULL CHECK (total_minor >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  payment_reference text,
  payment_verified_at timestamptz,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, site_id),
  CONSTRAINT customer_orders_lead_fk FOREIGN KEY (lead_id, site_id) REFERENCES leads(id, site_id) ON DELETE CASCADE,
  CONSTRAINT customer_orders_site_org_fk FOREIGN KEY (site_id, org_id) REFERENCES sites(id, org_id) ON DELETE CASCADE,
  CONSTRAINT customer_orders_paid_check CHECK (status <> 'PAID' OR payment_verified_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS customer_orders_payment_ref_unique ON customer_orders(org_id, payment_reference) WHERE payment_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS customer_orders_site_status_idx ON customer_orders(site_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS customer_order_items (
  order_id uuid NOT NULL,
  site_id uuid NOT NULL,
  product_id uuid NOT NULL,
  name_snapshot text NOT NULL,
  unit_price_minor integer NOT NULL CHECK (unit_price_minor >= 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  PRIMARY KEY (order_id, product_id),
  CONSTRAINT customer_order_items_order_fk FOREIGN KEY (order_id, site_id) REFERENCES customer_orders(id, site_id) ON DELETE CASCADE,
  CONSTRAINT customer_order_items_product_fk FOREIGN KEY (product_id, site_id) REFERENCES catalogue_products(id, site_id)
);
