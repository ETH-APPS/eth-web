-- Upgrade smoke fixture. Run only in a fresh disposable local *_test database
-- migrated through 20261207120000_glossary_entries (before the nullable migration).
BEGIN;

DO $$
BEGIN
    IF right(current_database(), 5) <> '_test' OR NOT EXISTS (
        SELECT FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'GlossaryEntry'
          AND column_name = 'articleId' AND is_nullable = 'NO'
    ) THEN
        RAISE EXCEPTION 'Expected a *_test database with the required-article schema';
    END IF;
END $$;

WITH author AS (
    INSERT INTO "User" (id, email, "firstName", "updatedAt")
    VALUES (gen_random_uuid(), 'glossary-upgrade@example.test', 'Fixture', now())
    RETURNING id
), media AS (
    INSERT INTO "MediaAsset" (
        id, kind, "objectKey", "publicUrl", "mimeType", "sizeBytes", width, height, "uploadedById"
    )
    SELECT gen_random_uuid(), kind, 'glossary-upgrade/' || kind,
           'https://cdn.example.test/glossary-upgrade.webp', 'image/webp', 128, 800, 400, author.id
    FROM author CROSS JOIN unnest(ARRAY['ARTICLE_COVER', 'BANNER_ILLUSTRATION']::"MediaKind"[]) AS kind
    RETURNING id, kind, "uploadedById"
), banner AS (
    INSERT INTO "ArticleBanner" (id, title, description, "imageMediaId", "createdById", "updatedAt")
    SELECT gen_random_uuid(), 'Fixture Banner', 'Fixture description', id, "uploadedById", now()
    FROM media WHERE kind = 'BANNER_ILLUSTRATION'
    RETURNING id
), category AS (
    INSERT INTO "ArticleCategory" (id, name, "normalizedName", slug)
    VALUES (gen_random_uuid(), 'Glossary Upgrade', 'glossary upgrade', 'glossary-upgrade')
    RETURNING id
), article AS (
    INSERT INTO "Article" (
        id, slug, title, "metaDescription", "coverMediaId", "coverImageAlt", "bodyHtml",
        "keyPoints", "categoryId", "bannerId", "authorId", "publishedAt", "updatedAt"
    )
    SELECT gen_random_uuid(), 'glossary-upgrade', 'Fixture Article', 'Fixture summary', media.id,
           'Fixture cover', '<p>Fixture article</p>', ARRAY[]::text[], category.id, banner.id, media."uploadedById",
           '2020-01-01T00:00:00Z', '2020-01-02T00:00:00Z'
    FROM media CROSS JOIN category CROSS JOIN banner WHERE media.kind = 'ARTICLE_COVER'
    RETURNING id
)
INSERT INTO "GlossaryEntry" (id, keyword, "normalizedKeyword", "articleId", "createdAt", "updatedAt")
SELECT gen_random_uuid(), term, lower(term), article.id,
       '2020-01-03T00:00:00.123456Z', '2020-01-04T00:00:00.654321Z'
FROM article CROSS JOIN (VALUES ('CBM'), ('Volume')) AS keywords(term);

COMMIT;