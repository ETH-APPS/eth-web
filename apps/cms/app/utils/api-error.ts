import axios from 'axios'
import type { ApiErrorResponse } from '#shared/types/api'

export function cmsApiFailure(error: unknown) {
  const response = axios.isAxiosError<ApiErrorResponse>(error) ? error.response : undefined
  return { status: response?.status, detail: response?.data?.data?.error ?? response?.data?.error }
}

export function cmsAccessError(status: number | undefined) {
  if (status === 401) return 'Sesi berakhir. Silakan masuk kembali ke CMS.'
  if (status === 403) return 'Akun ini tidak memiliki akses CMS. Periksa izin sebelum mencoba lagi.'
  return ''
}

export function articleDeleteMessage(error: unknown) {
  const { status, detail } = cmsApiFailure(error)
  if (status === 409 && detail?.code === 'ARTICLE_USED_BY_GLOSSARY')
    return 'Artikel masih digunakan di Glosarium. Lepas artikel dari keyword, pindahkan tujuan, atau hapus keyword terkait sebelum menghapus artikel ini.'
  return 'Artikel gagal dihapus. Coba lagi.'
}