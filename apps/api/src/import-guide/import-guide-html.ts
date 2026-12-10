import sanitizeHtml from 'sanitize-html';
import { isFaqHref } from '../articles/article-faq.js';
import { fieldValidationException } from '../http/validation-exception.js';

const tags = [
  'p',
  'h2',
  'h3',
  'strong',
  'em',
  'br',
  'a',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
];
const attributes: Record<string, string[]> = {
  p: ['style'],
  h2: ['id', 'style', 'data-toc-label'],
  h3: ['id', 'style', 'data-toc-label'],
  a: ['href', 'rel', 'target'],
  th: ['scope', 'colspan', 'rowspan'],
  td: ['colspan', 'rowspan'],
  ol: ['start'],
};
const alignment = /^text-align:\s*(left|center|right|justify)\s*;?$/i;
const reservedIds =
  /^(?:toc-children-|complete-guide-|mobile-import-toc$|footer$|header$|__nuxt$|quote$)/;

export function sanitizeGuideBody(raw: string) {
  let unsupported = false;
  let invalidAnchor = false;
  let invalidHeading = false;
  let heading: { text: string } | undefined;
  let hasText = false;
  let hasH2 = false;
  let depth = 0;
  const ids = new Set<string>();
  const titles = new Set<string>();
  const bodyHtml = sanitizeHtml(raw, {
    allowedTags: tags,
    allowedAttributes: attributes,
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: false,
    onOpenTag(tag, attrs) {
      if (
        !tags.includes(tag) ||
        Object.keys(attrs).some((key) => !(attributes[tag] ?? []).includes(key))
      )
        unsupported = true;
      if (
        (attrs.style && !alignment.test(attrs.style.trim())) ||
        (attrs['data-toc-label']?.length ?? 0) > 180 ||
        (tag === 'a' && !isFaqHref(attrs.href)) ||
        ('scope' in attrs &&
          !['row', 'col', 'rowgroup', 'colgroup'].includes(attrs.scope)) ||
        ['colspan', 'rowspan', 'start'].some(
          (key) => key in attrs && !/^[1-9]\d{0,2}$/.test(attrs[key]),
        )
      )
        unsupported = true;
      if (tag === 'h2' || tag === 'h3') {
        if (heading || depth !== 0) invalidHeading = true;
        if (tag === 'h2') hasH2 = true;
        if (tag === 'h3' && !hasH2) invalidHeading = true;
        const id = attrs.id;
        if (
          !id ||
          !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) ||
          id.length > 100 ||
          reservedIds.test(id) ||
          ids.has(id)
        )
          invalidAnchor = true;
        else ids.add(id);
        heading = { text: '' };
      }
      depth++;
    },
    onCloseTag(tag) {
      depth--;
      if ((tag === 'h2' || tag === 'h3') && heading) {
        const title = heading.text
          .replace(/&nbsp;/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
        if (!title || titles.has(title)) invalidHeading = true;
        if (title) titles.add(title);
        heading = undefined;
      }
    },
    textFilter(text) {
      if (text.replace(/[\s\p{Cc}\p{Cf}]/gu, '')) hasText = true;
      if (heading) heading.text += text;
      return text;
    },
    transformTags: {
      a: (_tag, attrs) => ({
        tagName: 'a',
        attribs: {
          ...attrs,
          target: '_blank',
          rel: attrs.rel?.toLowerCase().split(/\s+/).includes('nofollow')
            ? 'noopener noreferrer nofollow'
            : 'noopener noreferrer',
        },
      }),
    },
  });
  const error = unsupported
    ? 'UNSUPPORTED_HTML'
    : invalidAnchor
      ? 'INVALID_OR_DUPLICATE_ANCHOR'
      : invalidHeading
        ? 'INVALID_OR_DUPLICATE_HEADING'
        : !hasText || !hasH2
          ? 'REQUIRED'
          : undefined;
  if (error) throw fieldValidationException({ bodyHtml: [error] });
  return bodyHtml;
}
