-- Casting roles show an outline icon in the new theme instead of a cover photograph.
-- The icon is chosen by an administrator in the role editor; this adds the column
-- (backward compatible: older code ignores it) and gives the originally seeded
-- roles their icons.
ALTER TABLE roles ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT 'mask';

UPDATE roles SET icon = CASE slug
  WHEN 'principal-actor' THEN 'mask'
  WHEN 'dancer' THEN 'music'
  WHEN 'side-character' THEN 'userStar'
  WHEN 'fighter' THEN 'swords'
  WHEN 'background-artist' THEN 'users'
  WHEN 'senior-artist' THEN 'armchair'
  WHEN 'body-double' THEN 'userSquare'
  WHEN 'stunt-performer' THEN 'flame'
  ELSE icon END;
