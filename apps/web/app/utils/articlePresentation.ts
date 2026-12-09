import type { ArticleCard, ArticleTocSection } from '#shared/types/article'

export function formatArticleDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(value))
}

export function formatArticleUpdateDate(updatedAt: string, publishedAt: string) {
  if (!(Date.parse(updatedAt) > Date.parse(publishedAt))) return undefined

  const updatedDate = formatArticleDate(updatedAt)
  return updatedDate === formatArticleDate(publishedAt) ? undefined : updatedDate
}

export function articleCard(article: ArticleCard) {
  return {
    id: article.slug,
    title: article.title,
    releaseDate: formatArticleDate(article.publishedAt),
    tags: article.tags.map(tag => tag.name),
    image: article.cover.url,
    imageAlt: article.coverImageAlt,
    to: `/artikel/${encodeURIComponent(article.slug)}`,
  }
}

export function prepareArticleContent(sourceHtml: string) {
  const toc: ArticleTocSection[] = []
  let childNumber = 0
  // The backend sanitizes HTML and does not retain heading IDs. Generate IDs
  // from position so duplicate headings and inline formatting remain safe.
  const bodyHtml = sourceHtml.replace(/<h([23])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi, (heading, level: string, content: string) => {
    const title = content.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    if (level === '2') {
      childNumber = 0
      const number = String(toc.length + 1)
      const id = `article-section-${number}`
      toc.push({ id, number, title, children: [] })
      return heading.replace(/^<h2\b/i, `<h2 id="${id}"`)
    }
    const section = toc.at(-1)
    if (!section)
      return heading
    const number = `${section.number}.${++childNumber}`
    const id = `article-section-${section.number}-${childNumber}`
    section.children.push({ id, number, title })
    return heading.replace(/^<h3\b/i, `<h3 id="${id}"`)
  })
  return { bodyHtml, toc }
}
