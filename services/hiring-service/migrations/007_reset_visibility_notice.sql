-- The default casting-visibility notice no longer mentions role registrations.
-- Only the old default text is removed (so the new default shows); a notice an admin wrote themselves is kept.
DELETE FROM settings
 WHERE key = 'castingVisibilityNotice'
   AND value = '"Your casting profile is visible to verified casting professionals while at least one role registration is active."'::jsonb;
