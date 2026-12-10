interface GuideHeading {
  id: string
  title: string
  children: GuideHeading[]
}

function decodeHeadingText(text: string) {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, name: string) => entities[name] ?? "'").replace(/\s+/g, ' ').trim()
}

export function formatImportGuideBody(bodyHtml: string) {
  const toc: GuideHeading[] = []
  const wrapTables = (html: string) => html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/g, table =>
    `<div class="guide-table" role="region" aria-label="Tabel panduan impor" tabindex="0">${table}</div>`)
  // The API canonicalizes the restricted HTML; only its H2/H3 elements carry anchors.
  const headings = [...bodyHtml.matchAll(/<(h[23])\b([^>]*)>([\s\S]*?)<\/\1>/g)]
  let rendered = wrapTables(bodyHtml.slice(0, headings[0]?.index ?? bodyHtml.length))
  rendered = rendered.trim() ? `<div>${rendered}</div>` : ''
  let open = 0
  for (const [index, heading] of headings.entries()) {
    const [tag, level, attributes = '', text = ''] = heading
    const id = attributes.match(/\sid="([a-z][a-z0-9-]*)"/)?.[1]
    if (!id) continue
    const label = decodeHeadingText(attributes.match(/\sdata-toc-label="([^"]+)"/)?.[1] ?? text.replace(/<\/?[^>]+>/g, ''))
    const end = heading.index! + tag.length
    const content = wrapTables(bodyHtml.slice(end, headings[index + 1]?.index ?? bodyHtml.length))
    const item = { id, title: label, children: [] }
    const grouped = level === 'h3' && open > 0
    while (open > (grouped ? 1 : 0)) {
      rendered += '</section>'
      open--
    }
    if (grouped) toc.at(-1)?.children.push(item)
    else toc.push(item)
    rendered += `<section id="${id}"><${level}${attributes.replace(/\sid="[^"]+"/, '')}>${text}</${level}>${content}`
    open++
  }
  return { html: rendered + '</section>'.repeat(open), toc }
}