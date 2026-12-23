import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sanitizeArticleFaq } from '../articles/article-faq.js';
import { PrismaService } from '../database/prisma.service.js';
import { type EditorialPage, Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import {
  type GuideContentDto,
  importGuideKey,
  type SaveGuideDto,
} from './import-guide.dto.js';
import { sanitizeGuideBody } from './import-guide-html.js';

const where = { key: importGuideKey };
const conflict = () =>
  new ConflictException({
    code: 'GUIDE_VERSION_CONFLICT',
    message: 'The guide has changed. Reload the current version.',
  });

type StoredGuide = Pick<GuideContentDto, keyof GuideContentDto>;

function contentFromJson(value: Prisma.JsonValue): StoredGuide | null {
  if (value === null) return null;
  // Explicit projection keeps legacy JSON-LD keys out of both API contracts.
  const {
    eyebrow,
    title,
    intro,
    keyPoints,
    tagIds,
    bodyHtml,
    faq,
    seoTitle,
    seoDescription,
    seoKeywords,
    authorId,
  } = value as Prisma.JsonObject;
  return {
    eyebrow,
    title,
    intro,
    keyPoints,
    tagIds,
    bodyHtml,
    faq,
    seoTitle,
    seoDescription,
    seoKeywords,
    authorId: authorId ?? null,
  } as StoredGuide;
}

const authorIdentity = {
  slug: true,
  user: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.AuthorProfileSelect;
function authorOption({
  slug,
  user,
}: Prisma.AuthorProfileGetPayload<{ select: typeof authorIdentity }>) {
  return {
    id: user.id,
    slug,
    name: [user.firstName, user.lastName].filter(Boolean).join(' '),
  };
}

function prepareContent(content: GuideContentDto): Prisma.InputJsonObject {
  const { faq, bodyHtml, ...fields } = content;
  const errors: Record<string, string[]> = {};
  const faqTitle = faq?.title?.trim() ?? '';
  const subtitle = faq?.subtitle?.trim() ?? '';
  const items = (faq?.items ?? []).map(({ question, answerHtml }) => ({
    question: question?.trim() ?? '',
    answerHtml: answerHtml ?? '',
  }));
  for (const field of [
    'eyebrow',
    'title',
    'intro',
    'seoTitle',
    'seoDescription',
  ] as const) {
    if (!fields[field].trim()) errors[field] = ['REQUIRED'];
  }
  if (
    !fields.keyPoints.length ||
    fields.keyPoints.some((point) => !point.trim())
  )
    errors.keyPoints = ['REQUIRED'];
  if (faq) {
    if (!faqTitle) errors['faq.title'] = ['REQUIRED'];
    if (!subtitle) errors['faq.subtitle'] = ['REQUIRED'];
    if (!items.length) errors['faq.items'] = ['REQUIRED'];
    items.forEach((item, index) => {
      if (!item.question) errors[`faq.items.${index}.question`] = ['REQUIRED'];
    });
  }
  if (Object.keys(errors).length) throw fieldValidationException(errors);
  const safeFaq = faq
    ? sanitizeArticleFaq({
        subtitle,
        description: faq.description,
        items,
      })
    : null;
  return {
    ...fields,
    bodyHtml: sanitizeGuideBody(bodyHtml),
    faq: safeFaq && { ...safeFaq, title: faqTitle },
  };
}

@Injectable()
export class ImportGuideService {
  constructor(private readonly prisma: PrismaService) {}

  async listAuthors() {
    const profiles = await this.prisma.authorProfile.findMany({
      select: authorIdentity,
      orderBy: [
        { user: { firstName: 'asc' } },
        { user: { lastName: 'asc' } },
        { slug: 'asc' },
      ],
    });
    return profiles.map(authorOption);
  }

  private async validateReferences(
    content: GuideContentDto,
    db: Prisma.TransactionClient,
  ) {
    if ((await this.tags(content.tagIds, db)).length !== content.tagIds.length)
      throw fieldValidationException({ tagIds: ['INVALID_REFERENCE'] });
    if (
      content.authorId &&
      !(await db.authorProfile.findUnique({
        where: { userId: content.authorId },
        select: { userId: true },
      }))
    )
      throw fieldValidationException({ authorId: ['INVALID_REFERENCE'] });
  }

  private async tags(
    ids: string[],
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (!ids.length) return [];
    const tags = await db.articleTag.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, slug: true },
    });
    const byId = new Map(tags.map((tag) => [tag.id, tag]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  private async published(page: EditorialPage | null) {
    if (!page?.publishedAt) return null;
    const content = contentFromJson(page.published);
    if (!content) return null;
    const [tags, profile] = await Promise.all([
      this.tags(content.tagIds),
      content.authorId
        ? this.prisma.authorProfile.findUnique({
            where: { userId: content.authorId },
            select: {
              ...authorIdentity,
              user: { select: { ...authorIdentity.user.select, avatarUrl: true } },
              jobTitle: true,
              bio: true,
              linkedinUrl: true,
            },
          })
        : null,
    ]);
    return {
      ...content,
      key: importGuideKey,
      tags,
      author: profile
        ? {
            ...authorOption(profile),
            avatarUrl: profile.user.avatarUrl,
            jobTitle: profile.jobTitle,
            bio: profile.bio,
            linkedinUrl: profile.linkedinUrl,
          }
        : null,
      publishedAt: page.publishedAt,
      updatedAt: page.updatedAt,
      revision: page.revision,
    };
  }

  async getPublished() {
    const result = await this.published(
      await this.prisma.editorialPage.findUnique({ where }),
    );
    if (!result) throw new NotFoundException('Guide not published');
    return result;
  }

  private async cmsState(page: EditorialPage | null) {
    return {
      key: importGuideKey,
      draft: contentFromJson(page?.draft ?? null),
      published: await this.published(page),
      version: page?.version ?? 0,
    };
  }

  async getCms() {
    return this.cmsState(await this.prisma.editorialPage.findUnique({ where }));
  }

  async save({ version, content }: SaveGuideDto) {
    const page = await this.prisma.$transaction(async (db) => {
      await db.editorialPage.createMany({ data: where, skipDuplicates: true });
      const current = await db.editorialPage.findUnique({ where });
      if ((current?.version ?? 0) !== version) throw conflict();
      const published = prepareContent(content);
      await this.validateReferences(content, db);
      const now = new Date();
      const { count } = await db.editorialPage.updateMany({
        where: { ...where, version },
        data: {
          published,
          // Leave any legacy draft byte-for-byte intact and never use it as input.
          version: { increment: 1 },
          revision: { increment: 1 },
          publishedAt: current?.publishedAt ?? now,
          updatedAt: now,
        },
      });
      if (!count) throw conflict();
      return db.editorialPage.findUniqueOrThrow({ where });
    });
    return this.cmsState(page);
  }
}
