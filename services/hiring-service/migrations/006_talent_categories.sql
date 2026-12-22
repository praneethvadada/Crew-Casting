-- Talent categories: what kind of work a member does (Principals, Background, Kids, ...).
-- Admin-managed (rename, enable/disable, add, reorder); members pick them in the Master Profile.
CREATE TABLE IF NOT EXISTS talent_categories (
  slug       TEXT PRIMARY KEY,
  label      TEXT NOT NULL,
  enabled    BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO talent_categories (slug, label, sort_order) VALUES
  ('principals', 'Principals', 0),
  ('background', 'Background', 1),
  ('kids', 'Kids', 2),
  ('stunts', 'Stunts', 3),
  ('voice-over', 'Voice-Over', 4),
  ('special-skills', 'Special Skills', 5),
  ('models', 'Models', 6),
  ('animal-wrangler', 'Animal Wrangler', 7),
  ('infants', 'Infants', 8)
ON CONFLICT (slug) DO NOTHING;

-- Single or multiple choice, set by the admin.
INSERT INTO settings (key, value) VALUES ('talentCategoryMode', '"multiple"') ON CONFLICT (key) DO NOTHING;
