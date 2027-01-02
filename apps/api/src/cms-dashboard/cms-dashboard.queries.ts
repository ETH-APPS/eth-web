import { Prisma } from '../generated/prisma/client.js';

// One row per content item. Revision drafts are working copies, not new articles.
export function dashboardEntries(now: Date) {
  return Prisma.sql`WITH entries AS (
    SELECT a.id, 'ARTICLE' AS kind,
      CASE WHEN a."publishedAt" <= ${now} THEN 'PUBLISHED' ELSE 'SCHEDULED' END AS status,
      a."authorId", a.title, a.slug, a."metaDescription", a."coverMediaId"::text AS "coverMediaId",
      a."coverImageAlt", a."categoryId"::text AS "categoryId", a."publishedAt", a."updatedAt",
      EXISTS (SELECT 1 FROM "ArticleDraft" r WHERE r."articleId" = a.id) AS "hasRevisionDraft"
    FROM "Article" a
    UNION ALL
    SELECT d.id, 'DRAFT', 'DRAFT', d."authorId", d.title,
      CASE WHEN jsonb_typeof(d.payload->'slug') = 'string' THEN d.payload->>'slug' END,
      CASE WHEN jsonb_typeof(d.payload->'metaDescription') = 'string' THEN d.payload->>'metaDescription' END,
      d.payload->>'coverMediaId', COALESCE(d.payload->>'coverImageAlt', ''),
      d.payload->>'categoryId', NULL::timestamptz, d."updatedAt", false
    FROM "ArticleDraft" d WHERE d."articleId" IS NULL
  )`;
}

// Current-state timestamps only: no permanent history or attribution to an editor.
export function dashboardChanges(now: Date) {
  return Prisma.sql`WITH changes AS (
    SELECT a.id AS "resourceId", 'ARTICLE' AS "resourceType", a.title,
      CASE WHEN a."publishedAt" <= ${now} AND a."publishedAt" >= a."updatedAt" THEN 'PUBLISHED'
        WHEN a."updatedAt" > a."createdAt" THEN 'UPDATED' ELSE 'CREATED' END AS "changeType",
      CASE WHEN a."publishedAt" <= ${now} AND a."publishedAt" >= a."updatedAt"
        THEN a."publishedAt" ELSE a."updatedAt" END AS "occurredAt"
    FROM "Article" a
    UNION ALL
    SELECT d.id, 'DRAFT', d.title, 'SAVED', d."updatedAt" FROM "ArticleDraft" d
    UNION ALL
    SELECT b.id, 'BANNER', b.title,
      CASE WHEN b."updatedAt" > b."createdAt" THEN 'UPDATED' ELSE 'CREATED' END, b."updatedAt"
    FROM "ArticleBanner" b
    UNION ALL
    SELECT c.id, 'CATEGORY', c.name, 'CREATED', c."createdAt" FROM "ArticleCategory" c
    UNION ALL
    SELECT t.id, 'TAG', t.name, 'CREATED', t."createdAt" FROM "ArticleTag" t
  )`;
}
