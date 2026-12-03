import sanitizeHtml from 'sanitize-html';
import { fieldValidationException } from '../http/validation-exception.js';
import type { ArticleFaqDto } from './dto/article-faq.dto.js';

const allowedTags = ['p', 'strong', 'em', 'br', 'a', 'ul', 'ol', 'li'];
const linkAttributes = ['href', 'target', 'rel'];

function isFaqHref(href: string | undefined) {
  if (!href || /[\\\s\p{Cc}]/u.test(href)) return false;
  if (href.startsWith('/')) return !href.startsWith('//');
  if (!/^https?:\/\/[^/]/i.test(href)) return false;
  return Boolean(URL.parse(href)?.hostname);
}

export function sanitizeArticleFaq(faq: ArticleFaqDto) {
  const fields: Record<string, string[]> = {};
  const items = faq.items.map(({ question, answerHtml }, index) => {
    let unsupported = false;
    let hasText = false;
    const answer = sanitizeHtml(answerHtml, {
      allowedTags,
      allowedAttributes: { a: linkAttributes },
      allowedSchemes: ['http', 'https'],
      allowProtocolRelative: false,
      onOpenTag(tag, attributes) {
        if (
          !allowedTags.includes(tag) ||
          (tag === 'a'
            ? !isFaqHref(attributes.href) ||
              Object.keys(attributes).some(
                (key) => !linkAttributes.includes(key),
              )
            : Object.keys(attributes).length > 0)
        ) {
          unsupported = true;
        }
      },
      transformTags: {
        a: (_tag, { href }) => ({
          tagName: 'a',
          attribs: { href, target: '_blank', rel: 'noopener noreferrer' },
        }),
      },
      textFilter(text) {
        if (text.replace(/[\s\p{Cc}\p{Cf}]/gu, '')) hasText = true;
        return text;
      },
    });
    if (unsupported || !hasText) {
      fields[`faq.items.${index}.answerHtml`] = [
        unsupported ? 'UNSUPPORTED_HTML' : 'REQUIRED',
      ];
    }
    return { question, answerHtml: answer };
  });
  if (Object.keys(fields).length) throw fieldValidationException(fields);
  return { subtitle: faq.subtitle, description: faq.description, items };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readArticleFaq(value: unknown) {
  if (!isObject(value)) return null;
  const { subtitle, description, items } = value;
  if (
    typeof subtitle !== 'string' ||
    typeof description !== 'string' ||
    !Array.isArray(items) ||
    items.length < 1 ||
    items.length > 20
  )
    return null;

  const mapped: { question: string; answerHtml: string }[] = [];
  for (const item of items) {
    if (!isObject(item)) return null;
    const { question, answerHtml } = item;
    if (typeof question !== 'string' || typeof answerHtml !== 'string')
      return null;
    mapped.push({ question, answerHtml });
  }
  return { subtitle, description, items: mapped };
}
