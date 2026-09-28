CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- The Master Profile: information that belongs to the person, reused by every
-- role registration. `data` holds answers to the admin-configured Master
-- Profile form; well-known keys are projected into columns for search.
CREATE TABLE profiles (
  user_id UUID PRIMARY KEY,
  email CITEXT NOT NULL,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  display_name TEXT,
  date_of_birth DATE,
  gender TEXT,
  phone TEXT,
  city TEXT,
  province TEXT,
  country TEXT,
  headshot_asset_id UUID,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  form_version_id UUID,
  completion INT NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  email_verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX profiles_name_trgm ON profiles USING gin ((first_name || ' ' || last_name || ' ' || coalesce(display_name,'')) gin_trgm_ops);
CREATE INDEX profiles_city_idx ON profiles(lower(city));
CREATE INDEX profiles_data_gin ON profiles USING gin (data jsonb_path_ops);

-- Versioned legal documents (Terms, Privacy Policy, Casting Visibility consent…)
CREATE TABLE legal_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL,
  version TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  required BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  published_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (type, version)
);

-- Consent records store *which version* was accepted, never a bare boolean.
CREATE TABLE consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  document_type TEXT NOT NULL,
  document_version TEXT NOT NULL,
  consent_type TEXT NOT NULL DEFAULT 'explicit',
  purpose TEXT,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_at TIMESTAMPTZ,
  ip TEXT
);
CREATE INDEX consents_user_idx ON consents(user_id, document_type);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT,
  dedupe_key TEXT UNIQUE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

CREATE TABLE notification_preferences (
  user_id UUID PRIMARY KEY,
  email_opportunities BOOLEAN NOT NULL DEFAULT true,
  email_messages BOOLEAN NOT NULL DEFAULT true,
  email_registration BOOLEAN NOT NULL DEFAULT true,
  sms_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Privacy (PIPEDA) access / correction / deletion requests.
CREATE TABLE data_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('access','export','correction','deletion')),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','completed','rejected')),
  note TEXT,
  resolution TEXT,
  handled_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days',
  completed_at TIMESTAMPTZ
);
CREATE INDEX data_requests_status_idx ON data_requests(status, created_at);

-- Idempotency for at-least-once event delivery.
CREATE TABLE processed_events (
  event_id TEXT PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
