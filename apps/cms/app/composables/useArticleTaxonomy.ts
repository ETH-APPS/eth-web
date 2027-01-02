import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { isAxiosError } from 'axios'
import type { ArticleTaxonomy } from '#shared/types/article'
import { cmsDashboardKey } from '~/composables/useCmsDashboard'
import {
  createTaxonomy,
  deleteTaxonomy,
  listTaxonomy,
  updateTaxonomy,
  type TaxonomyResource,
} from '~/services/api/articles'

function sortByName(values: ArticleTaxonomy[]) {
  return values.sort((left, right) => left.name.localeCompare(right.name))
}

export function useArticleTaxonomy(resource: TaxonomyResource) {
  const { $api } = useNuxtApp()
  const queryClient = useQueryClient()
  const queryKey = ['articles', resource] as const
  const label = resource === 'categories' ? 'Kategori' : 'Tag'

  const query = useQuery({
    queryKey,
    queryFn: () => listTaxonomy($api, resource),
    staleTime: 5 * 60 * 1000,
  })

  const createMutation = useMutation({
    mutationFn: (name: string) => createTaxonomy($api, resource, name),
    onSuccess: async (item) => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<ArticleTaxonomy[]>(queryKey, values => (
        sortByName([...(values ?? []).filter(value => value.id !== item.id), item])
      ))
      void queryClient.invalidateQueries({ queryKey })
      void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
      toast.success(`${label} “${item.name}” berhasil ditambahkan.`)
    },
    onError: () => toast.error(`${label} gagal ditambahkan. Periksa isian lalu coba lagi.`),
  })

  const updateMutation = useMutation({
    mutationFn: (input: { id: string, name: string }) => updateTaxonomy($api, resource, input.id, input.name),
    onSuccess: async (item) => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<ArticleTaxonomy[]>(queryKey, values => (
        sortByName((values ?? []).map(value => (value.id === item.id ? item : value)))
      ))
      void queryClient.invalidateQueries({ queryKey: ['articles'] })
      void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
      toast.success(`${label} “${item.name}” berhasil diperbarui.`)
    },
    onError: (error) => {
      if (isAxiosError(error) && error.response?.status === 404) return
      toast.error(`${label} gagal diperbarui. Periksa isian lalu coba lagi.`)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTaxonomy($api, resource, id),
    onSuccess: async (_data, id) => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<ArticleTaxonomy[]>(queryKey, values => (
        (values ?? []).filter(value => value.id !== id)
      ))
      void queryClient.invalidateQueries({ queryKey: ['articles'] })
      void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
      toast.success(`${label} berhasil dihapus.`)
    },
    onError: (error) => {
      if (isAxiosError(error) && error.response?.status === 404) return
      toast.error(`${label} gagal dihapus. Periksa pemakaiannya lalu coba lagi.`)
    },
  })

  function create(name: string) {
    createMutation.reset()
    return createMutation.mutateAsync(name)
  }

  function update(id: string, name: string) {
    updateMutation.reset()
    return updateMutation.mutateAsync({ id, name })
  }

  function remove(id: string) {
    deleteMutation.reset()
    return deleteMutation.mutateAsync(id)
  }

  return {
    items: computed(() => query.data.value ?? []),
    isLoading: query.isPending,
    loadError: query.error,
    reload: query.refetch,
    isCreating: createMutation.isPending,
    createError: createMutation.error,
    create,
    isUpdating: updateMutation.isPending,
    updateError: updateMutation.error,
    update,
    isDeleting: deleteMutation.isPending,
    deleteError: deleteMutation.error,
    remove,
  }
}
