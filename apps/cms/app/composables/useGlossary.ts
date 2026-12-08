import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { Ref } from 'vue'
import type { SaveGlossaryEntry } from '#shared/types/glossary'
import { listPublishedArticles } from '~/services/api/articles'
import { deleteGlossaryEntry, listGlossary, saveGlossaryEntry } from '~/services/api/glossary'

const glossaryKey = ['glossary', 'cms-list'] as const

export function useGlossary(page: Ref<number>, search: Ref<string>) {
  const { $api } = useNuxtApp()
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: glossaryKey })
  const query = useQuery({
    queryKey: [...glossaryKey, page, search] as const,
    queryFn: ({ queryKey: [, , page, q], signal }) => listGlossary($api, { page, limit: 12, q: q || undefined }, signal),
  })
  const save = useMutation({
    mutationFn: ({ id, input }: { id?: string, input: SaveGlossaryEntry }) => saveGlossaryEntry($api, input, id),
    onSuccess: () => { void refresh() },
    retry: false,
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteGlossaryEntry($api, id),
    onSuccess: () => { void refresh() },
    retry: false,
  })
  return { query, save: save.mutateAsync, remove: remove.mutateAsync, refresh }
}

export function useGlossaryArticleChoices(page: Ref<number>, search: Ref<string>) {
  const { $api } = useNuxtApp()
  return useQuery({
    queryKey: ['articles', 'glossary-picker', page, search] as const,
    queryFn: ({ queryKey: [, , page, q], signal }) => listPublishedArticles($api, { page, limit: 6, q: q || undefined }, signal),
    placeholderData: keepPreviousData,
  })
}