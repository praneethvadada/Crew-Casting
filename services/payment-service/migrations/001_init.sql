CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SEQUENCE receipt_seq START 1001;

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  registration_id UUID,
  role_id UUID,
  purpose TEXT NOT NULL,
  description TEXT NOT NULL,
  currency TEXT NOT NULL,
  subtotal_cents INT NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents INT NOT NULL DEFAULT 0,
  tax_cents INT NOT NULL DEFAULT 0,
  total_cents INT NOT NULL CHECK (total_cents >= 0),
  refunded_cents INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created','pending','succeeded','failed','cancelled','refunded','partially_refunded')),
  provider TEXT NOT NULL,
  provider_ref TEXT,
  provider_payment_id TEXT,
  checkout_url TEXT,
  customer_email TEXT,
  failure_reason TEXT,
  receipt_number TEXT UNIQUE,
  idempotency_key TEXT UNIQUE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  succeeded_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX payments_provider_ref_idx ON payments(provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX payments_user_idx ON payments(user_id, created_at DESC);
CREATE INDEX payments_registration_idx ON payments(registration_id);
CREATE INDEX payments_status_idx ON payments(status, created_at DESC);

-- Append-only log of every state change and provider interaction.
CREATE TABLE payment_events (
  id BIGSERIAL PRIMARY KEY,
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payment_events_payment_idx ON payment_events(payment_id, id);

-- Webhook idempotency: each provider event is processed at most once.
CREATE TABLE webhook_events (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  type TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  error TEXT,
  PRIMARY KEY (provider, event_id)
);

CREATE TABLE refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id),
  amount_cents INT NOT NULL CHECK (amount_cents > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed')),
  provider_ref TEXT,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
