import { useQuery } from '@tanstack/vue-query'
import { getArticleHomepage } from '~/services/api/articles'

export function useArticleHomepage(enabled: MaybeRefOrGetter<boolean> = true) {
  const { $api } = useNuxtApp()
  return useQuery({
    queryKey: ['articles', 'homepage'],
    queryFn: ({ signal }) => getArticleHomepage($api, signal),
    enabled: computed(() => toValue(enabled)),
  })
}
