-- The current theme shows no website photographs, so the temporary design placeholders
-- (stock images seeded for the earlier theme) are retired: unlinked from the website
-- slots and from role covers, and archived in the image library. Nothing is deleted;
-- an administrator can still restore them from the Archived tab.
UPDATE site_image_slots SET image_id = NULL, updated_at = now()
 WHERE image_id IN (SELECT id FROM brand_images WHERE is_placeholder);

UPDATE roles SET cover_image_id = NULL, cover_image_url = NULL
 WHERE cover_image_id IN (SELECT id FROM brand_images WHERE is_placeholder);

UPDATE brand_images SET status = 'archived', updated_at = now()
 WHERE is_placeholder AND status = 'active';
