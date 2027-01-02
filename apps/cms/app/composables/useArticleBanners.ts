import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { isAxiosError } from 'axios'
import type { ArticleBanner } from '#shared/types/article'
import { cmsDashboardKey } from '~/composables/useCmsDashboard'
import { createBanner as createBannerRequest, deleteBanner as deleteBannerRequest, listBanners, updateBanner as updateBannerRequest, type CreateBannerInput, type UpdateBannerInput } from '~/services/api/articles'

const bannerKey = ['articles', 'banners'] as const

export function useArticleBanners() {
  const { $api } = useNuxtApp()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: bannerKey,
    queryFn: ({ signal }) => listBanners($api, signal),
    staleTime: 5 * 60 * 1000,
  })
  // Keep upload variables (File) out of the Vue Query mutation cache.
  async function saveBanner(request: () => Promise<ArticleBanner>, editing: boolean) {
    try {
      const banner = await request()
      await queryClient.cancelQueries({ queryKey: bannerKey })
      queryClient.setQueryData<ArticleBanner[]>(bannerKey, (values = []) => {
        if (editing && values.some(item => item.id === banner.id))
          return values.map(item => item.id === banner.id ? banner : item)
        return [banner, ...values.filter(item => item.id !== banner.id)]
      })
      void queryClient.invalidateQueries({ queryKey: bannerKey })
      void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
      if (editing) {
        // Embedded banners in article/draft reads are now stale. Do not reload an open editor.
        for (const key of ['detail', 'cms-detail', 'cms-list', 'draft', 'revision-editor'])
          void queryClient.invalidateQueries({ queryKey: ['articles', key], refetchType: 'none' })
      }
      toast.success(editing ? 'Perubahan banner berhasil disimpan.' : 'Banner berhasil dibuat.')
      return banner
    } catch (error) {
      toast.error('Penyimpanan banner belum terkonfirmasi.')
      throw error
    }
  }

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteBannerRequest($api, id),
    onSuccess: async (_, id) => {
      await queryClient.cancelQueries({ queryKey: bannerKey })
      queryClient.setQueryData<ArticleBanner[]>(bannerKey, values => (
        (values ?? []).filter(item => item.id !== id)
      ))
      void queryClient.invalidateQueries({ queryKey: bannerKey })
      void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
      toast.success('Banner berhasil dihapus.')
    },
    onError: (error) => {
      if (isAxiosError(error) && error.response?.status === 404) return
      toast.error('Banner gagal dihapus. Periksa pemakaiannya lalu coba lagi.')
    },
  })

  function deleteBanner(id: string) {
    deleteMutation.reset()
    return deleteMutation.mutateAsync(id)
  }

  function createBanner(input: CreateBannerInput) {
    return saveBanner(() => createBannerRequest($api, input), false)
  }

  function updateBanner(id: string, input: UpdateBannerInput) {
    return saveBanner(() => updateBannerRequest($api, id, input), true)
  }

  return {
    banners: computed(() => query.data.value ?? []),
    isLoading: query.isPending,
    loadError: query.error,
    reloadBanners: query.refetch,
    createBanner,
    updateBanner,
    isDeletingBanner: deleteMutation.isPending,
    deleteBanner,
  }
}
