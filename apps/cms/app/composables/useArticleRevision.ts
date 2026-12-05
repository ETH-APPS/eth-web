import axios from 'axios'
import { toast } from 'vue-sonner'
import { useQueryClient } from '@tanstack/vue-query'
import { createArticleRevisionDraft } from '~/services/api/articles'

export function useArticleRevision() {
  const { $api } = useNuxtApp()
  const queryClient = useQueryClient()
  const pendingArticleId = ref<string>()
  const revisionError = ref('')

  async function openRevision(articleId: string) {
    if (pendingArticleId.value) return
    pendingArticleId.value = articleId
    revisionError.value = ''
    try {
      const draft = await createArticleRevisionDraft($api, articleId)
      // The POST snapshot lacks the enriched media from the draft detail GET.
      void queryClient.invalidateQueries({ queryKey: ['articles', 'draft', draft.id], exact: true, refetchType: 'none' })
      void queryClient.invalidateQueries({ queryKey: ['articles', 'cms-list'] })
      await navigateTo(`/articles/${encodeURIComponent(draft.id)}/edit?draft=1`)
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined
      revisionError.value = status === 401 ? 'Sesi berakhir. Masuk kembali untuk membuka revisi.'
        : status === 403 ? 'Akun ini tidak memiliki akses CMS. Periksa izin sebelum mencoba lagi.'
          : status === 404 ? 'Artikel tidak ditemukan atau bukan milik Anda. Perbarui daftar dan coba lagi.'
            : 'Draft revisi gagal dibuka. Periksa koneksi lalu pilih aksi revisi lagi.'
      toast.error(revisionError.value)
    } finally {
      pendingArticleId.value = undefined
    }
  }

  return { openRevision, pendingArticleId, revisionError }
}
