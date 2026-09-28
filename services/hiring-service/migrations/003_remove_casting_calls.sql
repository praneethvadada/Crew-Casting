-- Casting calls are removed from the product (2026-09-28): Canada Casting Studio
-- does not publish production requirements. Directors and producers browse
-- talent profiles, and the studio contacts talent through Messages.
ALTER TABLE threads DROP COLUMN IF EXISTS requirement_id;
DROP TABLE IF EXISTS applications;
DROP TABLE IF EXISTS casting_requirements;
