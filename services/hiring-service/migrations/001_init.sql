CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ── Dynamic form engine ─────────────────────────────────────────────────────
-- Form → Version → Step → Section → Field. Admins edit the single DRAFT
-- version; publishing freezes it (and stores an immutable JSON snapshot).
-- Registrations pin the version they were submitted against, so later edits
-- never corrupt existing submissions. No table is ever created per role.
CREATE TABLE forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'role_registration' CHECK (kind IN ('master_profile','role_registration','custom')),
  description TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX forms_one_master ON forms(kind) WHERE kind = 'master_profile' AND archived_at IS NULL;

CREATE TABLE form_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id UUID NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  version INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  snapshot JSONB,
  notes TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  published_by UUID,
  UNIQUE (form_id, version)
);
CREATE UNIQUE INDEX form_versions_one_draft ON form_versions(form_id) WHERE status = 'draft';
CREATE UNIQUE INDEX form_versions_one_published ON form_versions(form_id) WHERE status = 'published';

CREATE TABLE form_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL REFERENCES form_versions(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  position INT NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX form_steps_version_idx ON form_steps(version_id, position);

CREATE TABLE form_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id UUID NOT NULL REFERENCES form_steps(id) ON DELETE CASCADE,
  version_id UUID NOT NULL REFERENCES form_versions(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  position INT NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT true,
  conditions JSONB
);
CREATE INDEX form_sections_step_idx ON form_sections(step_id, position);

CREATE TABLE form_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id UUID NOT NULL REFERENCES form_sections(id) ON DELETE CASCADE,
  version_id UUID NOT NULL REFERENCES form_versions(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  type TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT,
  placeholder TEXT,
  required BOOLEAN NOT NULL DEFAULT false,
  default_value JSONB,
  validation JSONB NOT NULL DEFAULT '{}'::jsonb,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  media JSONB NOT NULL DEFAULT '{}'::jsonb,
  conditions JSONB,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private','restricted')),
  width TEXT NOT NULL DEFAULT 'full' CHECK (width IN ('full','half','third')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  position INT NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (version_id, key)
);
CREATE INDEX form_fields_section_idx ON form_fields(section_id, position);

-- ── Casting roles (categories) ──────────────────────────────────────────────
CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT,
  description TEXT,
  cover_image_url TEXT,
  image_asset_id UUID,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','hidden')),
  requires_verification BOOLEAN NOT NULL DEFAULT false,
  sort_order INT NOT NULL DEFAULT 0,
  form_id UUID REFERENCES forms(id) ON DELETE SET NULL,
  requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Pricing & validity (integer cents; tax in basis points)
  currency TEXT NOT NULL DEFAULT 'CAD',
  fee_cents INT NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  renewal_fee_cents INT CHECK (renewal_fee_cents >= 0),
  tax_rate_bps INT NOT NULL DEFAULT 0 CHECK (tax_rate_bps BETWEEN 0 AND 5000),
  tax_label TEXT,
  discount_type TEXT NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none','percent','fixed')),
  discount_value INT NOT NULL DEFAULT 0,
  discount_ends_at TIMESTAMPTZ,
  validity_value INT NOT NULL DEFAULT 12 CHECK (validity_value > 0),
  validity_unit TEXT NOT NULL DEFAULT 'month' CHECK (validity_unit IN ('day','month','year')),
  expiring_soon_days INT NOT NULL DEFAULT 30,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);

-- ── Role registrations (independent per role) ───────────────────────────────
CREATE TABLE registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  role_id UUID NOT NULL REFERENCES roles(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','form_completed','payment_pending','paid','under_verification','active','expiring_soon','expired','cancelled')),
  form_version_id UUID REFERENCES form_versions(id),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  completion INT NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ,
  -- Price/validity snapshot of what the user is paying for
  currency TEXT,
  fee_cents INT,
  discount_cents INT,
  tax_cents INT,
  total_cents INT,
  validity_value INT,
  validity_unit TEXT,
  pending_is_renewal BOOLEAN NOT NULL DEFAULT false,
  current_payment_id UUID,
  paid_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  activated_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  verification_note TEXT,
  verified_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role_id)
);
CREATE INDEX registrations_role_status_idx ON registrations(role_id, status);
CREATE INDEX registrations_expiry_idx ON registrations(expires_at) WHERE status IN ('active','expiring_soon');
CREATE INDEX registrations_data_gin ON registrations USING gin (data jsonb_path_ops);

CREATE TABLE registration_events (
  id BIGSERIAL PRIMARY KEY,
  registration_id UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id UUID,
  note TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX registration_events_reg_idx ON registration_events(registration_id, id);

-- Every paid term (initial + renewals).
CREATE TABLE registration_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL UNIQUE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  amount_cents INT NOT NULL,
  currency TEXT NOT NULL,
  is_renewal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Casting opportunities ───────────────────────────────────────────────────
CREATE TABLE casting_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  production TEXT NOT NULL,
  production_type TEXT,
  description TEXT,
  role_id UUID REFERENCES roles(id),
  location_city TEXT,
  location_province TEXT,
  age_min INT,
  age_max INT,
  genders TEXT[] NOT NULL DEFAULT '{}',
  skills TEXT[] NOT NULL DEFAULT '{}',
  experience_level TEXT,
  shoot_start DATE,
  shoot_end DATE,
  shoot_details TEXT,
  compensation TEXT,
  additional_requirements TEXT,
  deadline TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','closed','archived')),
  cover_image_url TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);
CREATE INDEX casting_requirements_status_idx ON casting_requirements(status, deadline);

CREATE TABLE applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_id UUID NOT NULL REFERENCES casting_requirements(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  registration_id UUID REFERENCES registrations(id),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','shortlisted','declined','withdrawn')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (requirement_id, user_id)
);

-- ── Messaging (production communication) ───────────────────────────────────
CREATE TABLE threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  talent_user_id UUID NOT NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('casting_inquiry','info_request','production','audition','opportunity','support','general')),
  requirement_id UUID REFERENCES casting_requirements(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_by UUID,
  talent_unread INT NOT NULL DEFAULT 0,
  staff_unread INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX threads_talent_idx ON threads(talent_user_id, last_message_at DESC);

CREATE TABLE messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL,
  sender_role TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX messages_thread_idx ON messages(thread_id, created_at);

-- ── Platform configuration ─────────────────────────────────────────────────
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE processed_events (
  event_id TEXT PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
