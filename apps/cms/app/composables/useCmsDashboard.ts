import { useQuery } from '@tanstack/vue-query'
import type { Ref } from 'vue'
import { getDashboard, getDashboardArticles, getDashboardChanges } from '~/services/api/dashboard'

export const cmsDashboardKey = ['cms-dashboard'] as const

export function useCmsDashboardPage() {
  const route = useRoute()
  return computed(() => {
    const page = Number(route.query.page)
    return Number.isInteger(page) && page >= 1 && page <= 1_000_000 ? page : 1
  })
}

export function useCmsDashboard() {
  const { $api } = useNuxtApp()
  return useQuery({
    queryKey: [...cmsDashboardKey, 'summary'],
    queryFn: ({ signal }) => getDashboard($api, signal),
  })
}

export function useCmsDashboardArticles(page: Ref<number>) {
  const { $api } = useNuxtApp()
  return useQuery({
    queryKey: computed(() => [...cmsDashboardKey, 'articles', page.value] as const),
    queryFn: ({ queryKey, signal }) => getDashboardArticles($api, queryKey[2], signal),
  })
}

export function useCmsDashboardChanges(page: Ref<number>) {
  const { $api } = useNuxtApp()
  return useQuery({
    queryKey: computed(() => [...cmsDashboardKey, 'changes', page.value] as const),
    queryFn: ({ queryKey, signal }) => getDashboardChanges($api, queryKey[2], signal),
  })
}