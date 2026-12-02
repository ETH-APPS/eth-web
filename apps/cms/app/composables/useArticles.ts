import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { listCmsArticles, listTaxonomy } from '~/services/api/articles'

export function useArticles() {
  const { $api } = useNuxtApp()
  const page = ref(1)
  const search = ref('')
  const category = ref('')
  const articlesQuery = useQuery({
    queryKey: computed(() => ['articles', 'cms-list', page.value, search.value, category.value]),
    queryFn: () => listCmsArticles($api, {
      page: page.value,
      limit: 12,
      ...(search.value ? { q: search.value } : {}),
      ...(category.value ? { category: category.value } : {}),
    }),
    placeholderData: keepPreviousData,
  })

  const categoriesQuery = useQuery({
    queryKey: ['articles', 'categories'],
    queryFn: () => listTaxonomy($api, 'categories'),
    staleTime: 5 * 60 * 1000,
  })

  const stats = computed(() => articlesQuery.data.value?.stats ?? { draft: 0, published: 0, scheduled: 0, categories: [] })

  function applyFilters(input: { search: string, category: string }) {
    page.value = 1
    search.value = input.search.trim()
    category.value = input.category
  }

  const itemsPerPage = 12
  const pageItems = computed(() => articlesQuery.data.value?.items ?? [])

  return {
    articles: pageItems,
    stats,
    pagination: computed(() => articlesQuery.data.value?.pagination ?? {
      page: 1,
      limit: itemsPerPage,
      total: 0,
      totalPages: 0,
    }),
    categories: computed(() => categoriesQuery.data.value ?? []),
    page,
    search,
    category,
    drafts: computed(() => articlesQuery.data.value?.items.filter(item => item.status === 'DRAFT') ?? []),
    applyFilters,
    refresh: articlesQuery.refetch,
    isLoading: computed(() => articlesQuery.isPending.value),
    isFetching: computed(() => articlesQuery.isFetching.value),
    error: computed(() => articlesQuery.error.value),
  }
}
