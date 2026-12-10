-- Add attribution only to legacy snapshots, without rewriting editorial content.
-- If this environment has no Baariq profile, the guide remains publishable without attribution.
UPDATE "EditorialPage" AS page
SET "published" = CASE
      WHEN page."published" IS NOT NULL AND NOT (page."published" ? 'authorId')
        THEN jsonb_set(page."published", '{authorId}', to_jsonb(profile."userId"))
      ELSE page."published" END,
    "draft" = CASE
      WHEN page."draft" IS NOT NULL AND NOT (page."draft" ? 'authorId')
        THEN jsonb_set(page."draft", '{authorId}', to_jsonb(profile."userId"))
      ELSE page."draft" END,
    "version" = page."version" + 1
FROM "AuthorProfile" AS profile
WHERE page."key" = 'IMPORT_CHINA_GUIDE' AND profile."slug" = 'baariq-ayumi'
  AND ((page."published" IS NOT NULL AND NOT (page."published" ? 'authorId'))
    OR (page."draft" IS NOT NULL AND NOT (page."draft" ? 'authorId')));