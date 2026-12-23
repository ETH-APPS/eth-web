ALTER TABLE "AuthorProfile" ADD COLUMN "previousSlugs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Preserve the public aliases introduced before CMS slug editing was available.
UPDATE "AuthorProfile" AS profile
SET "previousSlugs" = ARRAY[mapping.old_slug]
FROM (VALUES
  ('fa81fc25-129a-40fc-a413-517a886b2b98'::uuid, 'author-fa81fc25-129a-40fc-a413-517a886b2b98'),
  ('a1c9a905-ba09-41ed-a0f6-b20175884ca7'::uuid, 'author-a1c9a905-ba09-41ed-a0f6-b20175884ca7')
) AS mapping(user_id, old_slug)
WHERE profile."userId" = mapping.user_id AND profile.slug <> mapping.old_slug
  AND NOT EXISTS (SELECT 1 FROM "AuthorProfile" AS other WHERE other.slug = mapping.old_slug);
