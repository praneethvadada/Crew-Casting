-- ── Platform imagery with rights records ───────────────────────────────────
-- Every image shown on public/brand surfaces (website slots, role covers,
-- casting-call covers) comes from this library, together with the evidence
-- that Canada Casting Studio may use it commercially. Images whose licence has
-- expired, archived images and (in production) temporary placeholders are
-- never served.
CREATE TABLE brand_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  asset_id UUID,                      -- uploaded file (media-service, context 'site')
  source_url TEXT,                    -- external URL — temporary placeholders only
  alt TEXT NOT NULL DEFAULT '',
  origin TEXT CHECK (origin IN ('client_owned','commissioned','licensed_stock','generated','placeholder')),
  copyright_owner TEXT,
  license_source TEXT,                -- e.g. agency, contract or agreement reference
  license_type TEXT,                  -- e.g. "Royalty-free, commercial web & marketing"
  creator TEXT,                       -- photographer / creator
  usage_restrictions TEXT,
  license_expires_at DATE,
  credit_line TEXT,                   -- optional public credit shown with the image
  rights_document_asset_id UUID,      -- licence / release / agreement (private file)
  is_placeholder BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (asset_id IS NOT NULL OR source_url IS NOT NULL),
  CHECK (source_url IS NULL OR is_placeholder)
);
CREATE INDEX brand_images_status_idx ON brand_images(status, created_at DESC);

-- Named places on the website that show a photograph (homepage hero etc.).
CREATE TABLE site_image_slots (
  key TEXT PRIMARY KEY,
  image_id UUID REFERENCES brand_images(id) ON DELETE SET NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE roles ADD COLUMN cover_image_id UUID REFERENCES brand_images(id) ON DELETE SET NULL;
ALTER TABLE casting_requirements ADD COLUMN cover_image_id UUID REFERENCES brand_images(id) ON DELETE SET NULL;

-- Move existing covers into the library. External URLs become placeholders
-- (no rights evidence); uploaded images keep their file but need rights details.
INSERT INTO brand_images (title, source_url, origin, is_placeholder, license_type, usage_restrictions)
SELECT DISTINCT ON (u.url) u.title, u.url, 'placeholder', true, 'Unverified external image',
  'Temporary design placeholder. No rights evidence on file — replace before launch.'
FROM (
  SELECT cover_image_url AS url, 'Cover — ' || name AS title FROM roles WHERE cover_image_url LIKE 'https://%'
  UNION ALL
  SELECT cover_image_url, 'Cover — ' || title FROM casting_requirements WHERE cover_image_url LIKE 'https://%'
) u;

INSERT INTO brand_images (title, asset_id)
SELECT DISTINCT ON (u.asset) u.title, u.asset::uuid
FROM (
  SELECT substring(cover_image_url FROM '/api/v1/media/public/assets/([0-9a-f-]{36})') AS asset, 'Cover — ' || name AS title FROM roles
  UNION ALL
  SELECT substring(cover_image_url FROM '/api/v1/media/public/assets/([0-9a-f-]{36})'), 'Cover — ' || title FROM casting_requirements
) u WHERE u.asset IS NOT NULL;

UPDATE roles r SET cover_image_id = b.id FROM brand_images b
WHERE b.source_url = r.cover_image_url OR ('/api/v1/media/public/assets/' || b.asset_id::text) = r.cover_image_url;
UPDATE casting_requirements q SET cover_image_id = b.id FROM brand_images b
WHERE b.source_url = q.cover_image_url OR ('/api/v1/media/public/assets/' || b.asset_id::text) = q.cover_image_url;
