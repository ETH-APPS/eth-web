import type { GlossaryEntry } from '../types/glossary'

export const glossaryLetters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#']
export const glossaryLetterSlug = (letter: string) => letter === '#' ? 'other' : letter.toLowerCase()
export const glossaryLetterPath = (letter: string) => `/glossary?letter=${glossaryLetterSlug(letter)}`

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isEntry(value: unknown): value is GlossaryEntry {
  return isRecord(value) && typeof value.id === 'string' && typeof value.keyword === 'string'
    && typeof value.letter === 'string' && glossaryLetters.includes(value.letter)
    && (value.article === null || (isRecord(value.article) && typeof value.article.id === 'string'
      && typeof value.article.slug === 'string' && !['', '.', '..'].includes(value.article.slug)
      && typeof value.article.title === 'string'))
}

export function readGlossaryEntries(value: unknown): GlossaryEntry[] {
  if (!Array.isArray(value) || !value.every(isEntry)) throw new Error('Invalid glossary response')
  return value
}