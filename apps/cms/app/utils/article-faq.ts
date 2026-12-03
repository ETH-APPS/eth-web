import StarterKit from '@tiptap/starter-kit'
import type { ArticleFaq } from '#shared/types/article'

export const faqLimits = { subtitle: 180, description: 1000, items: 20, question: 300, answerHtml: 10000 }
export const articleJsonError = 'Ukuran JSON artikel dan FAQ melebihi 4 MiB. Kurangi isi artikel atau jawaban FAQ.'

export function isFaqHref(href: string) {
  if (!href || /[\\\s\p{Cc}]/u.test(href)) return false
  if (href.startsWith('/')) return !href.startsWith('//')
  return /^https?:\/\/[^/]/i.test(href) && Boolean(URL.parse(href)?.hostname)
}

export function faqExtensions() {
  return [StarterKit.configure({
    heading: false, blockquote: false, code: false, codeBlock: false,
    horizontalRule: false, strike: false, underline: false,
    link: {
      openOnClick: false, autolink: false, linkOnPaste: false,
      HTMLAttributes: { target: null, rel: null, class: null },
      isAllowedUri: isFaqHref,
    },
  })]
}

const tags = new Set(['p', 'strong', 'em', 'br', 'a', 'ul', 'ol', 'li'])

// Template contents remain inert, including resource-bearing elements. Never
// hand raw draft markup to the editor or attach template nodes to the page.
export function inspectFaqAnswer(raw: string) {
  const template = document.createElement('template')
  template.innerHTML = raw
  let normalizedLinks = false
  for (const element of template.content.querySelectorAll('*')) {
    if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !tags.has(element.localName))
      return { html: raw, editorHtml: '', supported: false, hasText: false }
    if (element.localName === 'a') {
      if (!isFaqHref(element.getAttribute('href') ?? '') || [...element.attributes].some(attr => !['href', 'target', 'rel'].includes(attr.name)))
        return { html: raw, editorHtml: '', supported: false, hasText: false }
      normalizedLinks ||= element.hasAttribute('target') || element.hasAttribute('rel')
      element.removeAttribute('target')
      element.removeAttribute('rel')
    } else if (element.attributes.length) {
      return { html: raw, editorHtml: '', supported: false, hasText: false }
    }
  }
  return {
    html: normalizedLinks ? template.innerHTML : raw,
    editorHtml: template.innerHTML,
    supported: true,
    hasText: Boolean(template.content.textContent?.replace(/[\s\p{Cc}\p{Cf}]/gu, '')),
  }
}

export function matchesFaq(actual: ArticleFaq | null | undefined, expected: ArticleFaq | null | undefined) {
  if (expected === undefined) return true
  if (!actual || !expected) return actual === expected
  return actual.subtitle === expected.subtitle && actual.description === expected.description
    && actual.items.length === expected.items.length
    && actual.items.every((item, index) => {
      const other = expected.items[index]!
      const canonical = (html: string) => {
        const answer = inspectFaqAnswer(html)
        return answer.supported ? answer.editorHtml : undefined
      }
      const expectedHtml = canonical(other.answerHtml)
      return item.question === other.question && expectedHtml !== undefined && canonical(item.answerHtml) === expectedHtml
    })
}