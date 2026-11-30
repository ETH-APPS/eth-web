import { useQuery } from '@tanstack/vue-query'
import { getArticleCatalog } from '~/services/api/articles'
import { articleCard } from '~/utils/articlePresentation'

export interface BlogArticleListItem {
  id: string
  title: string
  releaseDate: string
  tags: readonly string[]
  image: string
  imageAlt: string
  to: string
}

export function useAllBlogArticles() {
  const { $api } = useNuxtApp()
  const query = useQuery({
    queryKey: ['articles', 'catalog'],
    queryFn: ({ signal }) => getArticleCatalog($api, signal),
  })
  return {
    ...query,
    allArticles: computed<BlogArticleListItem[]>(() => (query.data.value ?? []).map(articleCard)),
  }
}
