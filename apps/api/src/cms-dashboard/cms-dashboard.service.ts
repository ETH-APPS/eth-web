import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { dashboardChanges, dashboardEntries } from './cms-dashboard.queries.js';
import type {
  CmsDashboardArticleDto,
  CmsDashboardChangeDto,
  CmsDashboardCategoryDto,
  CmsDashboardQueryDto,
  CmsDashboardPageQueryDto,
} from './cms-dashboard.dto.js';

type ArticleRow = Omit<
  CmsDashboardArticleDto,
  'canEdit' | 'canDelete' | 'publicPath' | 'publishedAt' | 'updatedAt'
> & {
  publishedAt: Date | null;
  updatedAt: Date;
};
type ChangeRow = Omit<
  CmsDashboardChangeDto,
  'id' | 'canEdit' | 'occurredAt'
> & { occurredAt: Date };

function pagination(page: number, limit: number, total: number) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

@Injectable()
export class CmsDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(query: CmsDashboardQueryDto) {
    const now = new Date();
    return this.prisma.$transaction(
      async (db) => {
        const [counts] = await db.$queryRaw<
          {
            published: number;
            scheduled: number;
            drafts: number;
            revisionDrafts: number;
            banners: number;
            categories: number;
            tags: number;
          }[]
        >(Prisma.sql`SELECT
        (SELECT count(*)::integer FROM "Article" WHERE "publishedAt" <= ${now}) AS published,
        (SELECT count(*)::integer FROM "Article" WHERE "publishedAt" > ${now}) AS scheduled,
        (SELECT count(*)::integer FROM "ArticleDraft" WHERE "articleId" IS NULL) AS drafts,
        (SELECT count(*)::integer FROM "ArticleDraft" WHERE "articleId" IS NOT NULL) AS "revisionDrafts",
        (SELECT count(*)::integer FROM "ArticleBanner") AS banners,
        (SELECT count(*)::integer FROM "ArticleCategory") AS categories,
        (SELECT count(*)::integer FROM "ArticleTag") AS tags`);
        const recentArticles = await this.readArticles(
          db,
          now,
          1,
          query.recentArticlesLimit,
        );
        const categories = await db.$queryRaw<
          CmsDashboardCategoryDto[]
        >(Prisma.sql`${dashboardEntries(now)}
        SELECT c.id, c.name, c.slug, count(e.id)::integer AS "articleCount"
        FROM "ArticleCategory" c LEFT JOIN entries e ON e."categoryId" = c.id::text
        GROUP BY c.id ORDER BY "articleCount" DESC, c.name ASC, c.id ASC LIMIT ${query.categoriesLimit}`);
        const tags = await db.articleTag.findMany({
          select: { id: true, name: true, slug: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: query.tagsLimit,
        });
        const recentChanges = await this.readChanges(
          db,
          now,
          1,
          query.changesLimit,
        );
        return {
          asOf: now.toISOString(),
          scope: 'ALL_AUTHORS' as const,
          totals: {
            articles: counts!.published + counts!.scheduled + counts!.drafts,
            banners: counts!.banners,
            categories: counts!.categories,
            tags: counts!.tags,
          },
          articleStatuses: {
            published: counts!.published,
            scheduled: counts!.scheduled,
            drafts: counts!.drafts,
            revisionDrafts: counts!.revisionDrafts,
          },
          recentArticles,
          categories: {
            items: categories,
            total: counts!.categories,
            remaining: Math.max(0, counts!.categories - categories.length),
          },
          tags: {
            items: tags,
            total: counts!.tags,
            remaining: Math.max(0, counts!.tags - tags.length),
          },
          recentChanges,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async articles(query: CmsDashboardPageQueryDto) {
    const now = new Date();
    return this.prisma.$transaction(
      (db) => this.readArticles(db, now, query.page, query.limit),
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  async changes(query: CmsDashboardPageQueryDto) {
    const now = new Date();
    return this.prisma.$transaction(
      (db) => this.readChanges(db, now, query.page, query.limit),
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  private async readArticles(
    db: Prisma.TransactionClient,
    now: Date,
    page: number,
    limit: number,
  ) {
    const entries = dashboardEntries(now);
    const [count] = await db.$queryRaw<{ total: number }[]>(
      Prisma.sql`${entries} SELECT count(*)::integer AS total FROM entries`,
    );
    const rows = await db.$queryRaw<ArticleRow[]>(Prisma.sql`${entries}
      SELECT e.id, e.kind, e.status, e.title, e.slug, e."metaDescription", e."coverImageAlt", e."publishedAt", e."updatedAt", e."hasRevisionDraft",
        json_build_object('id', u.id, 'name', concat_ws(' ', u."firstName", u."lastName")) AS author,
        CASE WHEN c.id IS NOT NULL THEN json_build_object('id', c.id, 'name', c.name, 'slug', c.slug) END AS category,
        CASE WHEN m.id IS NOT NULL THEN json_build_object('id', m.id, 'kind', m.kind, 'url', m."publicUrl",
          'mimeType', m."mimeType", 'sizeBytes', m."sizeBytes", 'width', m.width, 'height', m.height) END AS cover
      FROM entries e JOIN "User" u ON u.id = e."authorId"
      LEFT JOIN "ArticleCategory" c ON c.id::text = e."categoryId"
      LEFT JOIN "MediaAsset" m ON m.id::text = e."coverMediaId" AND m.kind = 'ARTICLE_COVER'
      ORDER BY e."updatedAt" DESC, e.id DESC, e.kind DESC
      OFFSET ${(page - 1) * limit} LIMIT ${limit}`);
    return {
      items: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        status: row.status,
        title: row.title,
        slug: row.slug,
        metaDescription: row.metaDescription,
        cover: row.cover,
        coverImageAlt: row.coverImageAlt,
        category: row.category,
        author: row.author,
        publishedAt: row.publishedAt?.toISOString() ?? null,
        updatedAt: row.updatedAt.toISOString(),
        hasRevisionDraft: row.hasRevisionDraft,
        canEdit: true,
        canDelete: true,
        publicPath:
          row.status === 'PUBLISHED' && row.slug
            ? `/artikel/${encodeURIComponent(row.slug)}`
            : null,
      })),
      pagination: pagination(page, limit, count!.total),
    };
  }

  private async readChanges(
    db: Prisma.TransactionClient,
    now: Date,
    page: number,
    limit: number,
  ) {
    const changes = dashboardChanges(now);
    const [count] = await db.$queryRaw<{ total: number }[]>(
      Prisma.sql`${changes} SELECT count(*)::integer AS total FROM changes`,
    );
    const rows = await db.$queryRaw<ChangeRow[]>(Prisma.sql`${changes}
      SELECT * FROM changes ORDER BY "occurredAt" DESC, "resourceId" DESC, "resourceType" DESC
      OFFSET ${(page - 1) * limit} LIMIT ${limit}`);
    return {
      mode: 'LATEST_STATE' as const,
      items: rows.map((row) => ({
        id: `${row.resourceType}:${row.resourceId}`,
        resourceId: row.resourceId,
        resourceType: row.resourceType,
        title: row.title,
        changeType: row.changeType,
        occurredAt: row.occurredAt.toISOString(),
        canEdit: true,
      })),
      pagination: pagination(page, limit, count!.total),
    };
  }
}
