import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import type { ArticleSidebarCta, SaveArticleSidebarCta } from '#shared/types/article-sidebar-cta'
import { getArticleSidebarCta, saveArticleSidebarCta } from '~/services/api/articleSidebarCta'
import { cmsAccessError, cmsApiFailure } from '~/utils/api-error'
import { sidebarCtaImageLimit, sidebarCtaImageTypes, sidebarCtaLinkError } from '~/utils/article-sidebar-cta'

const queryKey = ['article-sidebar-cta'] as const
const fieldMessages = {
  image: 'Gambar ditolak. Pilih file JPEG, PNG, atau WebP yang dapat dibaca.',
  imageAlt: 'Teks alternatif wajib diisi dan maksimal 300 karakter.',
  linkUrl: 'Link tujuan tidak valid.',
  openInNewTab: 'Link tujuan belum dapat disimpan untuk membuka tab baru.',
  version: 'Versi pengaturan tidak valid. Periksa pengaturan tersimpan.',
}

export function useArticleSidebarCta() {
  const { $api } = useNuxtApp()
  const client = useQueryClient()
  const query = useQuery({ queryKey, queryFn: ({ signal }) => getArticleSidebarCta($api, signal), retry: false, networkMode: 'always' })
  const mutation = useMutation({
    mutationFn: (input: SaveArticleSidebarCta) => saveArticleSidebarCta($api, input),
    retry: false,
    networkMode: 'always',
    gcTime: 0,
  })
  const baseline = shallowRef<ArticleSidebarCta | null>(null)
  const reviewed = shallowRef<ArticleSidebarCta | null>(null)
  const reviewRequired = ref(false)
  const checking = ref(false)
  const busy = ref(false)
  const accessStatus = ref<number>()
  const message = ref('')
  const reviewError = ref('')
  const imageAlt = ref('')
  const linkUrl = ref('')
  const file = shallowRef<File>()
  const objectUrl = ref('')
  const errors = reactive<Partial<Record<keyof typeof fieldMessages, string>>>({})
  const dirty = computed(() => Boolean(baseline.value && (file.value
    || imageAlt.value !== (baseline.value.imageAlt ?? '') || linkUrl.value !== (baseline.value.linkUrl ?? ''))))
  const loadError = computed(() => query.error.value
    ? cmsAccessError(cmsApiFailure(query.error.value).status) || 'Pengaturan tidak dapat dimuat. Coba muat ulang.' : '')
  const accessDenied = computed(() => Boolean(cmsAccessError(accessStatus.value ?? cmsApiFailure(query.error.value).status)))
  const canSave = computed(() => Boolean(baseline.value && dirty.value && !busy.value && !checking.value
    && !reviewRequired.value && !accessDenied.value))

  function clearFile() {
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = ''
    file.value = undefined
    delete errors.image
  }

  function clearErrors() {
    for (const field of Object.keys(fieldMessages) as (keyof typeof fieldMessages)[]) delete errors[field]
  }

  function adopt(settings: ArticleSidebarCta, keepInput = false) {
    baseline.value = settings
    if (!keepInput) {
      clearFile()
      imageAlt.value = settings.imageAlt ?? ''
      linkUrl.value = settings.linkUrl ?? ''
    }
    clearErrors()
    reviewed.value = null
    reviewRequired.value = false
    accessStatus.value = undefined
    reviewError.value = ''
    message.value = ''
  }

  watch(query.data, (settings) => {
    if (settings && !dirty.value && !busy.value && !checking.value && !reviewRequired.value
      && (!baseline.value || settings.version >= baseline.value.version)) adopt(settings)
  }, { immediate: true })

  watch(imageAlt, () => { delete errors.imageAlt })
  watch(linkUrl, () => {
    delete errors.linkUrl
    delete errors.openInNewTab
  })

  function chooseImage(event: Event) {
    const input = event.target as HTMLInputElement
    const next = input.files?.[0]
    input.value = ''
    if (!next) return
    if (next.size > sidebarCtaImageLimit) errors.image = 'Ukuran file gambar maksimal 5 MiB.'
    else if (!next.size || !sidebarCtaImageTypes.includes(next.type)) errors.image = 'Pilih gambar JPEG, PNG, atau WebP yang tidak kosong.'
    else {
      clearFile()
      file.value = next
      objectUrl.value = URL.createObjectURL(next)
    }
  }

  async function reviewSaved() {
    if (checking.value || busy.value) return
    checking.value = true
    reviewError.value = ''
    reviewed.value = null
    try {
      // Start a fresh read, not a pre-save/background GET already in flight.
      await client.cancelQueries({ queryKey, exact: true })
      const result = await query.refetch()
      if (!result.isSuccess) {
        const status = cmsApiFailure(result.error).status
        reviewError.value = cmsAccessError(status) || 'Versi server belum dapat dibaca. Isian Anda tetap tersimpan di halaman ini.'
        return
      }
      reviewed.value = result.data
      accessStatus.value = undefined
    } finally {
      checking.value = false
    }
  }

  function resolveReview(keepInput: boolean) {
    if (!reviewed.value || checking.value || busy.value) return
    if (!keepInput && !window.confirm('Pakai pengaturan server dan buang perubahan lokal?')) return
    adopt(reviewed.value, keepInput)
    if (keepInput) message.value = 'Versi server sudah ditinjau. Periksa pratinjau, lalu pilih Simpan perubahan jika ingin menyimpan isian Anda.'
  }

  async function save() {
    const current = baseline.value
    if (!canSave.value || !current) return
    clearErrors()
    message.value = ''
    const alt = imageAlt.value.trim()
    const link = linkUrl.value.trim()
    if (!alt || [...alt].length > 300) errors.imageAlt = fieldMessages.imageAlt
    if (!current.image && !file.value) errors.image = 'Pilih gambar untuk penyimpanan pertama.'
    const linkError = sidebarCtaLinkError(linkUrl.value)
    if (linkError) errors.linkUrl = linkError
    if (Object.values(errors).some(Boolean)) return

    busy.value = true
    let fetchConflict = false
    try {
      const saved = await mutation.mutateAsync({ version: current.version, image: file.value, imageAlt: alt, linkUrl: link, openInNewTab: Boolean(link) })
      await client.cancelQueries({ queryKey, exact: true })
      client.setQueryData(queryKey, saved)
      adopt(saved)
      message.value = 'Pengaturan CTA sidebar berhasil disimpan.'
      toast.success(message.value)
    } catch (error) {
      const { status, detail } = cmsApiFailure(error)
      if (status === 401 || status === 403) accessStatus.value = status
      for (const field of Object.keys(fieldMessages) as (keyof typeof fieldMessages)[]) {
        const codes = detail?.fields?.[field]
        if (codes?.length) errors[field] = field === 'image' && codes.includes('MAX_SIZE') ? 'Ukuran file gambar maksimal 5 MiB.' : fieldMessages[field]
      }
      fetchConflict = status === 409 && detail?.code === 'ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT'
      const uncertain = status === undefined || status === 408 || status >= 500
      reviewRequired.value = fetchConflict || uncertain || Boolean(errors.version)
      message.value = cmsAccessError(status) || (fetchConflict
        ? 'Konflik versi: pengaturan berubah di server. Tinjau versi server sebelum menyimpan lagi.'
        : uncertain ? 'Hasil simpan belum dapat dipastikan. Periksa pengaturan tersimpan sebelum mencoba lagi.'
          : status === 413 && !errors.image ? 'Total multipart melebihi 6 MiB.' : 'Pengaturan belum disimpan. Periksa isian Anda.')
      if (uncertain || fetchConflict) toast.warning(message.value)
      else toast.error(message.value)
    } finally {
      mutation.reset()
      busy.value = false
    }
    if (fetchConflict) await reviewSaved()
  }

  onBeforeUnmount(clearFile)
  return { baseline, reviewed, reviewRequired, checking, busy, dirty, message, reviewError, errors, accessDenied,
    loadError, loading: query.isFetching, reload: () => query.refetch(), canSave, imageAlt, linkUrl,
    file, objectUrl, chooseImage, clearFile, reviewSaved, resolveReview, save }
}