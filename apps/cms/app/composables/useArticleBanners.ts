import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { isAxiosError } from 'axios'
import type { ArticleBanner } from '#shared/types/article'
import { createBanner as createBannerRequest, deleteBanner as deleteBannerRequest, listBanners, updateBanner as updateBannerRequest, type CreateBannerInput, type UpdateBannerInput } from '~/services/api/articles'

const bannerKey = ['articles', 'banners'] as const

export function useArticleBanners() {
  const { $api } = useNuxtApp()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: bannerKey,
    queryFn: () => listBanners($api),
    staleTime: 5 * 60 * 1000,
  })
  const mutation = useMutation({
    mutationFn: (input: CreateBannerInput) => createBannerRequest($api, input),
    onSuccess: async (banner) => {
      await queryClient.cancelQueries({ queryKey: bannerKey })
      queryClient.setQueryData<ArticleBanner[]>(bannerKey, values => [
        banner,
        ...(values ?? []).filter(item => item.id !== banner.id),
      ])
      void queryClient.invalidateQueries({ queryKey: bannerKey })
      toast.success('Banner berhasil dibuat.')
    },
    onError: () => toast.error('Banner gagal dibuat. Periksa isian dan gambar lalu coba lagi.'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string, input: UpdateBannerInput }) => updateBannerRequest($api, id, input),
    onSuccess: async (banner) => {
      await queryClient.cancelQueries({ queryKey: bannerKey })
      queryClient.setQueryData<ArticleBanner[]>(bannerKey, values => (
        (values ?? []).map(item => item.id === banner.id ? banner : item)
      ))
      void queryClient.invalidateQueries({ queryKey: bannerKey })
      toast.success('Perubahan banner berhasil disimpan.')
    },
    onError: () => toast.error('Banner gagal disimpan. Periksa isian dan gambar lalu coba lagi.'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteBannerRequest($api, id),
    onSuccess: async (_, id) => {
      await queryClient.cancelQueries({ queryKey: bannerKey })
      queryClient.setQueryData<ArticleBanner[]>(bannerKey, values => (
        (values ?? []).filter(item => item.id !== id)
      ))
      void queryClient.invalidateQueries({ queryKey: bannerKey })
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
    mutation.reset()
    return mutation.mutateAsync(input)
  }

  function updateBanner(id: string, input: UpdateBannerInput) {
    updateMutation.reset()
    return updateMutation.mutateAsync({ id, input })
  }

  return {
    banners: computed(() => query.data.value ?? []),
    isLoading: query.isPending,
    loadError: query.error,
    reloadBanners: query.refetch,
    isCreatingBanner: mutation.isPending,
    bannerError: mutation.error,
    createBanner,
    isUpdatingBanner: updateMutation.isPending,
    bannerUpdateError: updateMutation.error,
    updateBanner,
    isDeletingBanner: deleteMutation.isPending,
    deleteBanner,
  }
}
