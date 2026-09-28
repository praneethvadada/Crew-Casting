-- Platform image library uploads (hiring-service brand_images) use context 'site'.
ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_context_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_context_check
  CHECK (context IN ('profile','registration','general','identity','role','requirement','site'));
