import { useQuery, useQueryClient } from '@tanstack/vue-query'
import type { ArticleSidebarCta } from '#shared/types/article-sidebar-cta'
import { getArticleSidebarCta } from '~/services/api/articleSidebarCta'

const queryKey = ['article-sidebar-cta'] as const

export function useArticleSidebarCta() {
  const { $api, isHydrating } = useNuxtApp()
  const client = useQueryClient()
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getArticleSidebarCta($api, signal),
    // Only successful queries are dehydrated. If SSR failed, leave its empty
    // markup intact and fetch again on the next article visit or reload.
    enabled: !import.meta.client || !isHydrating || client.getQueryData<ArticleSidebarCta | null>(queryKey) !== undefined,
    refetchOnMount: import.meta.client && isHydrating ? false : undefined,
  })

  onServerPrefetch(async () => {
    try {
      await query.suspense()
    }
    catch {
      // This optional query must not fail the article. Keep the query error,
      // and never write a successful null snapshot in its place.
    }
  })

  return query
}