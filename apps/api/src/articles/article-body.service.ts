import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import sanitizeHtml from 'sanitize-html';
import { MediaKind, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { fieldValidationException } from '../http/validation-exception.js';

const allowedBodyTags = [
  'p',
  'h2',
  'h3',
  'strong',
  'em',
  'br',
  'img',
  'a',
  'ul',
  'ol',
  'li',
  'table',
  'tbody',
  'tr',
  'th',
  'td',
] as const;
const textAlignStyle =
  /^\s*text-align:\s*(left|center|right|justify)\s*;?\s*$/i;
const allowedTextAlignStyles = {
  p: { 'text-align': [/^(left|center|right|justify)$/] },
  h2: { 'text-align': [/^(left|center|right|justify)$/] },
  h3: { 'text-align': [/^(left|center|right|justify)$/] },
};
// Supported by the installed sanitizer, but omitted by its @types package.
// An explicit empty rel must survive both passes and subsequent publishes.
const emptyRelOptions: sanitizeHtml.IOptions & {
  allowedEmptyAttributes: string[];
} = { allowedEmptyAttributes: ['rel'] };

function isSafeArticleHref(href: string | undefined) {
  if (!href || /\s/.test(href) || href.startsWith('//')) return false;
  if (href.startsWith('/')) return true;
  try {
    const url = new URL(href);
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

@Injectable()
export class ArticleBodyService {
  constructor(private readonly prisma: PrismaService) {}

  async sanitize(
    _authorId: string,
    rawHtml: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const tagNames = [...rawHtml.matchAll(/<\/?\s*([a-zA-Z0-9-]+)/g)].map(
      (match) => match[1]!.toLocaleLowerCase('en-US'),
    );
    if (
      tagNames.some(
        (tag) => !(allowedBodyTags as readonly string[]).includes(tag),
      ) ||
      /\son[a-z]+\s*=/i.test(rawHtml)
    ) {
      throw fieldValidationException({ bodyHtml: ['UNSUPPORTED_HTML'] });
    }

    let invalidFormatting = false;
    const preliminary = sanitizeHtml(rawHtml, {
      allowedTags: [...allowedBodyTags],
      allowedAttributes: {
        p: ['style'],
        h2: ['style'],
        h3: ['style'],
        a: ['href', 'rel'],
        img: ['data-media-id', 'alt'],
      },
      allowedStyles: allowedTextAlignStyles,
      allowedSchemes: ['http', 'https'],
      ...emptyRelOptions,
      allowProtocolRelative: false,
      enforceHtmlBoundary: true,
      transformTags: {
        '*': (tagName, attribs) => {
          if (
            ('style' in attribs &&
              (!['p', 'h2', 'h3'].includes(tagName) ||
                !textAlignStyle.test(attribs.style))) ||
            (tagName === 'a' && !isSafeArticleHref(attribs.href))
          ) {
            invalidFormatting = true;
          }
          return { tagName, attribs };
        },
      },
    });
    if (invalidFormatting) {
      throw fieldValidationException({ bodyHtml: ['UNSUPPORTED_HTML'] });
    }
    const mediaIds = [...preliminary.matchAll(/data-media-id="([^"]+)"/g)].map(
      (match) => match[1]!,
    );
    const uniqueMediaIds = [...new Set(mediaIds)];
    if (uniqueMediaIds.some((id) => !isUUID(id, '4'))) {
      throw fieldValidationException({ bodyHtml: ['INVALID_MEDIA_REFERENCE'] });
    }
    const media = uniqueMediaIds.length
      ? await db.mediaAsset.findMany({
          where: {
            id: { in: uniqueMediaIds },
            kind: MediaKind.ARTICLE_BODY,
          },
        })
      : [];
    if (media.length !== uniqueMediaIds.length) {
      throw fieldValidationException({ bodyHtml: ['INVALID_MEDIA_REFERENCE'] });
    }
    const mediaById = new Map(media.map((item) => [item.id, item]));

    let invalidImage = false;
    const bodyHtml = sanitizeHtml(preliminary, {
      allowedTags: [...allowedBodyTags],
      allowedAttributes: {
        p: ['style'],
        h2: ['style'],
        h3: ['style'],
        a: ['href', 'target', 'rel'],
        img: [
          'data-media-id',
          'src',
          'alt',
          'width',
          'height',
          'loading',
          'decoding',
        ],
      },
      allowedStyles: allowedTextAlignStyles,
      allowedSchemes: ['http', 'https'],
      ...emptyRelOptions,
      allowProtocolRelative: false,
      enforceHtmlBoundary: true,
      transformTags: {
        a: (_tagName, attribs) => {
          const tokens = (attribs.rel ?? 'noopener noreferrer')
            .toLowerCase()
            .split(/[\t\n\f\r ]+/);
          return {
            tagName: 'a',
            attribs: {
              href: attribs.href,
              target: '_blank',
              rel: ['noopener', 'noreferrer', 'nofollow', 'sponsored']
                .filter((token) => tokens.includes(token))
                .join(' '),
            },
          };
        },
        img: (_tagName, attribs) => {
          const id = attribs['data-media-id'];
          const item = id ? mediaById.get(id) : undefined;
          const alt = attribs.alt?.trim();
          if (!item || !alt) {
            invalidImage = true;
            return {
              tagName: 'img',
              attribs: {} as Record<string, string>,
            };
          }
          return {
            tagName: 'img',
            attribs: {
              'data-media-id': item.id,
              src: item.publicUrl,
              alt,
              width: String(item.width),
              height: String(item.height),
              loading: 'lazy',
              decoding: 'async',
            },
          };
        },
      },
    });
    if (invalidImage) {
      throw fieldValidationException({ bodyHtml: ['INVALID_IMAGE'] });
    }

    const text = sanitizeHtml(bodyHtml, {
      allowedTags: [],
      allowedAttributes: {},
    })
      .replace(/&nbsp;/g, ' ')
      .trim();
    if (!text && mediaIds.length === 0) {
      throw fieldValidationException({ bodyHtml: ['REQUIRED'] });
    }
    return bodyHtml;
  }
}
