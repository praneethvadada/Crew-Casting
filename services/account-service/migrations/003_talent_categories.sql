-- Talent categories chosen in the Master Profile, projected into a column so casting can search by them.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS talent_categories TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS profiles_talent_categories_idx ON profiles USING GIN (talent_categories);
-- Members who already answered (e.g. through a form field of the same key) are picked up on their next save.
UPDATE profiles SET talent_categories = ARRAY(SELECT jsonb_array_elements_text(data->'talent_categories'))
 WHERE jsonb_typeof(data->'talent_categories') = 'array';
