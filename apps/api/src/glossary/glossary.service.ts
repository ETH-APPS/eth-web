import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import type { GlossaryQueryDto } from './dto/glossary-query.dto.js';
import { glossaryLetter } from './glossary-keyword.js';

const entrySelect = {
  id: true,
  keyword: true,
  article: { select: { id: true, slug: true, title: true } },
} satisfies Prisma.GlossaryEntrySelect;

function toEntryResponse(
  entry: Prisma.GlossaryEntryGetPayload<{ select: typeof entrySelect }>,
) {
  return { ...entry, letter: glossaryLetter(entry.keyword) };
}

const entryOrder = [
  { normalizedKeyword: 'asc' },
  { id: 'asc' },
] satisfies Prisma.GlossaryEntryOrderByWithRelationInput[];

@Injectable()
export class GlossaryService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublished() {
    const entries = await this.prisma.glossaryEntry.findMany({
      where: {
        OR: [
          { articleId: null },
          { article: { publishedAt: { lte: new Date() } } },
        ],
      },
      select: entrySelect,
      orderBy: entryOrder,
    });
    return entries.map(toEntryResponse);
  }

  async listCms(query: GlossaryQueryDto) {
    const search = query.q?.trim().replace(/[\\%_]/g, '\\$&');
    const where: Prisma.GlossaryEntryWhereInput = search
      ? {
          OR: [
            { keyword: { contains: search, mode: 'insensitive' } },
            { article: { title: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {};
    return this.prisma.$transaction(
      async (db) => {
        const entries = await db.glossaryEntry.findMany({
          where,
          select: entrySelect,
          orderBy: entryOrder,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        });
        const total = await db.glossaryEntry.count({ where });
        return {
          items: entries.map(toEntryResponse),
          pagination: {
            page: query.page,
            limit: query.limit,
            total,
            totalPages: Math.ceil(total / query.limit),
          },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async save(
    input: { keyword: string; articleId: string | null },
    id?: string,
  ) {
    const now = new Date();
    try {
      return await this.prisma.$transaction(async (db) => {
        if (
          id &&
          !(await db.glossaryEntry.findUnique({
            where: { id },
            select: { id: true },
          }))
        ) {
          throw new NotFoundException('Glossary entry not found');
        }
        if (input.articleId !== null) {
          const article = await db.article.findUnique({
            where: { id: input.articleId },
            select: { publishedAt: true },
          });
          if (!article)
            throw fieldValidationException({
              articleId: ['INVALID_REFERENCE'],
            });
          if (article.publishedAt > now)
            throw fieldValidationException({
              articleId: ['ARTICLE_NOT_PUBLISHED'],
            });
        }
        const data = {
          keyword: input.keyword,
          normalizedKeyword: input.keyword.toLowerCase(),
          articleId: input.articleId,
        };
        const entry = id
          ? await db.glossaryEntry.update({
              where: { id },
              data,
              select: entrySelect,
            })
          : await db.glossaryEntry.create({ data, select: entrySelect });
        return toEntryResponse(entry);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002')
          throw new ConflictException({
            code: 'GLOSSARY_KEYWORD_CONFLICT',
            message: 'Glossary keyword is already in use',
          });
        if (error.code === 'P2003')
          throw fieldValidationException({ articleId: ['INVALID_REFERENCE'] });
        if (error.code === 'P2025')
          throw new NotFoundException('Glossary entry not found');
      }
      throw error;
    }
  }

  async delete(id: string) {
    try {
      await this.prisma.glossaryEntry.delete({ where: { id } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Glossary entry not found');
      }
      throw error;
    }
  }
}
