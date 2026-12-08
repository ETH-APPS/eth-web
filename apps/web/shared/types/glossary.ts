export interface GlossaryEntry {
  id: string
  keyword: string
  letter: string
  article: { id: string, slug: string, title: string } | null
}