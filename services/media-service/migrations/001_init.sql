CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Only metadata and object keys live here. The bytes live in private S3.
CREATE TABLE media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL,
  context TEXT NOT NULL DEFAULT 'general' CHECK (context IN ('profile','registration','general','identity','role','requirement')),
  registration_id UUID,
  field_key TEXT,
  category TEXT NOT NULL CHECK (category IN ('image','video','pdf','document')),
  classification TEXT NOT NULL CHECK (classification IN ('public','private','restricted')),
  s3_key TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  extension TEXT NOT NULL,
  declared_mime TEXT NOT NULL,
  detected_mime TEXT,
  size_bytes BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_upload' CHECK (status IN ('pending_upload','uploaded','processing','ready','failed','rejected','deleted')),
  approved BOOLEAN NOT NULL DEFAULT false,
  moderation_note TEXT,
  label TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  width INT,
  height INT,
  duration_sec NUMERIC(10,2),
  variants JSONB NOT NULL DEFAULT '{}'::jsonb,
  error TEXT,
  scan_status TEXT NOT NULL DEFAULT 'not_scanned',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  uploaded_at TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);
CREATE INDEX media_owner_idx ON media_assets(owner_user_id, created_at DESC) WHERE status <> 'deleted';
CREATE INDEX media_registration_idx ON media_assets(registration_id) WHERE registration_id IS NOT NULL;
CREATE INDEX media_status_idx ON media_assets(status, created_at);
