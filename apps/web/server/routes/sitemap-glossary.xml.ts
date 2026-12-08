import { glossaryLetters, glossaryLetterPath } from '../../shared/utils/glossary'
import { getPublicGlossary } from '../utils/glossaryApi'
import { escapeSitemapXml, getSitemapSiteUrl } from '../utils/sitemap'

export default defineEventHandler(async (event) => {
  const catalog = await getPublicGlossary(event)
  if (!catalog) return 'Glossary sitemap unavailable'

  const site = getSitemapSiteUrl(event)
  const available = new Set(catalog.data.map(entry => entry.letter))
  const paths = ['/glossary', ...glossaryLetters.filter(letter => available.has(letter)).map(glossaryLetterPath)]
  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map(path => `  <url><loc>${escapeSitemapXml(new URL(path, site).href)}</loc></url>`),
    '</urlset>',
  ].join('\n')
})