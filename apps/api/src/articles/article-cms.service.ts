import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { MediaKind, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  articleCardSelect,
  bannerInclude,
  draftPayloadObject,
  toArticleCardResponse,
  toCmsDraftCardResponse,
  type CmsDraftCard,
} from './article-response.mapper.js';
import type { ArticleQueryDto } from './dto/article-query.dto.js';

type CmsArticleStatus = 'PUBLISHED' | 'SCHEDULED';
type CmsEntry =
  | { id: string; status: CmsArticleStatus }
  | (CmsDraftCard & { status: 'DRAFT' });
type CmsCount = {
  status: CmsEntry['status'];
  categoryId: string | null;
  total: number;
};

// SQL merges the two tables before pagination, projecting only draft card fields.
// JSON references remain text: incomplete/legacy drafts must never be cast to UUID.
function cmsEntries(query: ArticleQueryDto, now: Date) {
  const search = query.q?.trim() ?? '';
  const filters = [Prisma.sql`TRUE`];
  if (query.category)
    filters.push(Prisma.sql`EXISTS (
    SELECT 1 FROM "ArticleCategory" c
    WHERE c.id::text = e."categoryId" AND c.slug = ${query.category})`);
  if (query.tag)
    filters.push(Prisma.sql`EXISTS (
    SELECT 1 FROM "ArticleTag" t
    WHERE e."tagIds" ? t.id::text AND t.slug = ${query.tag})`);
  if (query.author)
    filters.push(Prisma.sql`EXISTS (
    SELECT 1 FROM "AuthorProfile" p
    WHERE p."userId" = e."authorId" AND p.slug = ${query.author})`);
  if (search)
    filters.push(Prisma.sql`(
    strpos(lower(COALESCE(e.title, '')), lower(${search})) > 0 OR EXISTS (
      SELECT 1 FROM "ArticleTag" t WHERE e."tagIds" ? t.id::text
        AND strpos(lower(t.name), lower(${search})) > 0))`);
  return Prisma.sql`
    WITH entries AS (
      SELECT a.id, CASE WHEN a."publishedAt" <= ${now} THEN 'PUBLISHED' ELSE 'SCHEDULED' END AS status,
        a."updatedAt", a.title, a."authorId",
        a."categoryId"::text AS "categoryId",
        COALESCE((SELECT jsonb_agg(t."tagId"::text) FROM "ArticleTagAssignment" t
          WHERE t."articleId" = a.id), '[]'::jsonb) AS "tagIds",
        NULL::uuid AS "articleId", NULL::integer AS version, a."createdAt", NULL::jsonb AS payload
      FROM "Article" a
      UNION ALL
      SELECT d.id, 'DRAFT' AS status, d."updatedAt", d.title, d."authorId",
        d.payload->>'categoryId' AS "categoryId", d.payload->'tagIds' AS "tagIds",
        d."articleId", d.version, d."createdAt",
        jsonb_build_object('slug', d.payload->'slug', 'coverMediaId', d.payload->'coverMediaId',
          'coverImageAlt', d.payload->'coverImageAlt', 'categoryId', d.payload->'categoryId',
          'tagIds', d.payload->'tagIds', 'bannerId', d.payload->'bannerId') AS payload
      FROM "ArticleDraft" d
    ), filtered AS (
      SELECT e.* FROM entries e
      WHERE ${Prisma.join(filters, ' AND ')}
    )`;
}

@Injectable()
export class ArticleCmsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(_actorId: string, query: ArticleQueryDto) {
    const entries = cmsEntries(query, new Date());
    return this.prisma.$transaction(
      async (db) => {
        const rows = await db.$queryRaw<CmsEntry[]>(Prisma.sql`${entries}
        SELECT * FROM filtered ORDER BY "updatedAt" DESC, id DESC, status DESC
        OFFSET ${(query.page - 1) * query.limit} LIMIT ${query.limit}`);
        const counts = await db.$queryRaw<CmsCount[]>(Prisma.sql`${entries}
        SELECT status, "categoryId", count(*)::integer AS total
        FROM filtered GROUP BY status, "categoryId"`);
        const categories = await db.articleCategory.findMany({
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
        });
        const articles = await db.article.findMany({
          where: {
            id: {
              in: rows
                .filter((row) => row.status !== 'DRAFT')
                .map((row) => row.id),
            },
          },
          select: articleCardSelect,
        });
        const drafts = rows.filter((row) => row.status === 'DRAFT');
        const payloads = drafts.map((draft) =>
          draftPayloadObject(draft.payload),
        );
        const referenceIds = (field: string) => [
          ...new Set(
            payloads.flatMap((payload) => {
              const value = payload[field];
              return (Array.isArray(value) ? value : [value]).filter(
                (id): id is string => typeof id === 'string' && isUUID(id, '4'),
              );
            }),
          ),
        ];
        const media = await db.mediaAsset.findMany({
          where: {
            id: { in: referenceIds('coverMediaId') },
            kind: MediaKind.ARTICLE_COVER,
          },
        });
        const tags = await db.articleTag.findMany({
          where: { id: { in: referenceIds('tagIds') } },
        });
        const banners = await db.articleBanner.findMany({
          where: { id: { in: referenceIds('bannerId') } },
          include: bannerInclude,
        });
        const authors = await db.user.findMany({
          where: {
            id: { in: [...new Set(drafts.map((draft) => draft.authorId))] },
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            authorProfile: { select: { slug: true } },
          },
        });
        const references = {
          media: new Map(media.map((value) => [value.id, value])),
          categories: new Map(categories.map((value) => [value.id, value])),
          tags: new Map(tags.map((value) => [value.id, value])),
          banners: new Map(banners.map((value) => [value.id, value])),
        };
        const authorById = new Map(
          authors.map((author) => [author.id, author]),
        );
        const articleById = new Map(
          articles.map((article) => [article.id, article]),
        );
        const total = counts.reduce((sum, count) => sum + count.total, 0);
        return {
          items: rows.map((row) => {
            if (row.status === 'DRAFT')
              return toCmsDraftCardResponse(row, {
                ...references,
                author: authorById.get(row.authorId)!,
              });
            return {
              ...toArticleCardResponse(articleById.get(row.id)!),
              status: row.status,
            };
          }),
          pagination: {
            page: query.page,
            limit: query.limit,
            total,
            totalPages: Math.ceil(total / query.limit),
          },
          stats: {
            draft: counts
              .filter((count) => count.status === 'DRAFT')
              .reduce((sum, count) => sum + count.total, 0),
            published: counts
              .filter((count) => count.status === 'PUBLISHED')
              .reduce((sum, count) => sum + count.total, 0),
            scheduled: counts
              .filter((count) => count.status === 'SCHEDULED')
              .reduce((sum, count) => sum + count.total, 0),
            categories: categories.map(({ id, name }) => ({
              id,
              name,
              published:
                counts.find(
                  (count) =>
                    count.categoryId === id && count.status === 'PUBLISHED',
                )?.total ?? 0,
              drafts:
                counts.find(
                  (count) =>
                    count.categoryId === id && count.status === 'DRAFT',
                )?.total ?? 0,
              scheduled:
                counts.find(
                  (count) =>
                    count.categoryId === id && count.status === 'SCHEDULED',
                )?.total ?? 0,
            })),
          },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
