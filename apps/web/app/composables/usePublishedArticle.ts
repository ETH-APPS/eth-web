import { useQuery } from '@tanstack/vue-query'
import { getArticle } from '~/services/api/articles'

export function usePublishedArticle(slug: MaybeRefOrGetter<string>) {
  const { $api } = useNuxtApp()
  return useQuery({
    queryKey: computed(() => ['articles', 'detail', toValue(slug)]),
    queryFn: ({ signal }) => getArticle($api, toValue(slug), signal),
    enabled: computed(() => Boolean(toValue(slug))),
  })
}
