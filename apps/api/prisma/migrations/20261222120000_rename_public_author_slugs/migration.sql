-- Keep the previous public slugs as 301 aliases in apps/web/nuxt.config.ts.
-- Match both ID and old slug so unrelated or already-customized profiles stay intact.
UPDATE "AuthorProfile" AS profile
SET "slug" = mapping.new_slug, "updatedAt" = CURRENT_TIMESTAMP
FROM (VALUES
  ('fa81fc25-129a-40fc-a413-517a886b2b98'::uuid, 'author-fa81fc25-129a-40fc-a413-517a886b2b98', 'widya-nuraini'),
  ('a1c9a905-ba09-41ed-a0f6-b20175884ca7'::uuid, 'author-a1c9a905-ba09-41ed-a0f6-b20175884ca7', 'baariq-ayumi')
) AS mapping(user_id, old_slug, new_slug)
WHERE profile."userId" = mapping.user_id AND profile."slug" = mapping.old_slug;