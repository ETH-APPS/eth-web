import type { ArticleBanner } from '#shared/types/article'
import { BannerSaveUnconfirmed, type CreateBannerInput, type UpdateBannerInput } from '~/services/api/articles'
import { cmsAccessError, cmsApiFailure } from '~/utils/api-error'
import { articleCtaLinkError } from '~/utils/article-cta-link'

export const bannerImageAccept = 'image/jpeg,image/png,image/webp'
const maxBytes = 5 * 1024 * 1024
const fieldLabels = {
  title: 'Judul banner', description: 'Deskripsi', image: 'Gambar banner',
  mobileImage: 'Gambar mobile', mobileImageAlt: 'Teks alternatif gambar mobile',
  removeMobileImage: 'Penghapusan gambar mobile',
  linkUrl: 'Link tujuan',
}

function useBannerFile() {
  const file = shallowRef<File>()
  const url = ref('')
  function clear() {
    if (url.value) URL.revokeObjectURL(url.value)
    file.value = undefined
    url.value = ''
  }
  function choose(event: Event) {
    const input = event.target as HTMLInputElement
    const next = input.files?.[0]
    input.value = ''
    if (!next) return
    if (!bannerImageAccept.split(',').includes(next.type) || !next.size)
      return 'Pilih file JPG, PNG, atau WebP yang tidak kosong.'
    if (next.size > maxBytes) return 'Ukuran gambar maksimal 5 MiB.'
    clear()
    file.value = next
    url.value = URL.createObjectURL(next)
    return ''
  }
  onBeforeUnmount(clear)
  return { file, url, choose, clear }
}

export function useBannerForm(actions: {
  createBanner: (input: CreateBannerInput) => Promise<ArticleBanner>
  updateBanner?: (id: string, input: UpdateBannerInput) => Promise<ArticleBanner>
  reloadBanners: () => Promise<{ data?: ArticleBanner[], isError: boolean }>
}) {
  const stored = shallowRef<ArticleBanner>()
  const desktop = useBannerFile()
  const mobile = useBannerFile()
  const title = ref('')
  const description = ref('')
  const linkUrl = ref('')
  const mobileAlt = ref('')
  const removing = ref(false)
  const altBeforeReplacement = ref('')
  const errors = reactive({ title: '', description: '', linkUrl: '', image: '', mobileImage: '', mobileImageAlt: '', removeMobileImage: '' })
  const formError = ref('')
  const busy = ref(false)
  const checking = ref(false)
  const uncertain = ref(false)
  const attempted = shallowRef<{ id?: string, title: string, description: string }>()
  const reviewed = shallowRef<ArticleBanner[]>()
  const reviewError = ref('')
  const desktopUrl = computed(() => desktop.url.value || stored.value?.image.url)
  const mobileUrl = computed(() => removing.value ? undefined : mobile.url.value || stored.value?.mobileImage?.url)
  const dirty = computed(() => title.value !== (stored.value?.title ?? '') || description.value !== (stored.value?.description ?? '')
    || linkUrl.value !== (stored.value?.linkUrl ?? '')
    || mobileAlt.value !== (stored.value?.mobileImageAlt ?? '') || !!desktop.file.value || !!mobile.file.value || removing.value || uncertain.value)

  function clearErrors() {
    for (const field of Object.keys(errors) as (keyof typeof errors)[]) errors[field] = ''
    formError.value = ''
  }
  function reset(banner?: ArticleBanner) {
    desktop.clear()
    mobile.clear()
    stored.value = banner
    title.value = banner?.title ?? ''
    description.value = banner?.description ?? ''
    linkUrl.value = banner?.linkUrl ?? ''
    mobileAlt.value = banner?.mobileImageAlt ?? ''
    altBeforeReplacement.value = mobileAlt.value
    removing.value = false
    uncertain.value = false
    attempted.value = undefined
    reviewed.value = undefined
    reviewError.value = ''
    clearErrors()
  }
  function chooseDesktop(event: Event) {
    const result = desktop.choose(event)
    if (result !== undefined) errors.image = result
  }
  function chooseMobile(event: Event) {
    const replacing = !!mobile.file.value
    const result = mobile.choose(event)
    if (result === undefined) return
    errors.mobileImage = result
    if (result) return
    if (!replacing) altBeforeReplacement.value = mobileAlt.value
    mobileAlt.value = ''
    removing.value = false
    errors.mobileImageAlt = errors.removeMobileImage = ''
  }
  function cancelMobile() {
    if (mobile.file.value) mobileAlt.value = altBeforeReplacement.value
    mobile.clear()
    removing.value = false
    errors.mobileImage = errors.mobileImageAlt = errors.removeMobileImage = ''
  }
  function removeMobile() {
    cancelMobile()
    removing.value = true
  }

  async function reviewSaved() {
    if (!attempted.value || checking.value || busy.value) return
    checking.value = true
    reviewError.value = ''
    try {
      const result = await actions.reloadBanners()
      if (result.isError || !result.data) throw new Error()
      const { id, title, description } = attempted.value
      reviewed.value = result.data.filter(item => id ? item.id === id : item.title === title && item.description === description)
    } catch {
      reviewed.value = undefined
      reviewError.value = 'Banner tersimpan belum dapat dimuat. Isian lokal tetap tersedia.'
    } finally {
      checking.value = false
    }
  }

  function allowRetry() {
    if (!reviewed.value || checking.value) return
    uncertain.value = false
    reviewed.value = undefined
    formError.value = ''
  }

  async function save() {
    if (busy.value || uncertain.value || checking.value) return
    clearErrors()
    const content = { title: title.value.trim(), description: description.value.trim() }
    errors.linkUrl = articleCtaLinkError(linkUrl.value)
    const link = linkUrl.value.trim()
    const alt = mobileAlt.value.trim()
    if (!content.title || content.title.length > 180) errors.title = 'Isi judul banner (maksimal 180 karakter).'
    if (!content.description || content.description.length > 1000) errors.description = 'Isi deskripsi (maksimal 1.000 karakter).'
    if (!stored.value && !desktop.file.value) errors.image = 'Gambar banner wajib dipilih.'
    const writeAlt = !removing.value && (!!mobile.file.value
      || (!!stored.value?.mobileImage && mobileAlt.value !== (stored.value.mobileImageAlt ?? '')))
    if (writeAlt && (!alt || Array.from(alt).length > 300)) errors.mobileImageAlt = 'Isi teks alternatif gambar mobile (maksimal 300 karakter).'
    if (Object.values(errors).some(Boolean)) return

    // An omitted link in an older read must not turn into a clear on PUT.
    const linkInput = link !== (stored.value?.linkUrl ?? '') ? { linkUrl: link } : {}
    const mobileUpload = mobile.file.value ? { mobileImage: mobile.file.value, mobileImageAlt: alt } : {}
    const desktopInput = desktop.file.value ? { image: desktop.file.value } : {}
    attempted.value = { ...content, id: stored.value?.id }
    busy.value = true
    try {
      const banner = stored.value && actions.updateBanner
        ? await actions.updateBanner(stored.value.id, {
          ...content, ...linkInput, ...desktopInput, previousMobileImageId: stored.value.mobileImage?.id,
          ...(removing.value ? { removeMobileImage: true } : mobile.file.value ? mobileUpload
            : writeAlt && alt !== stored.value.mobileImageAlt ? { mobileImageAlt: alt } : {}),
        })
        : desktop.file.value && await actions.createBanner({ ...content, ...linkInput, image: desktop.file.value, ...mobileUpload })
      if (banner) reset(stored.value ? banner : undefined)
      return banner
    } catch (error) {
      const { status, detail } = cmsApiFailure(error)
      for (const field of Object.keys(errors) as (keyof typeof errors)[]) {
        const codes = detail?.fields?.[field]
        if (!codes?.length) continue
        errors[field] = codes.includes('MAX_SIZE') && (field === 'image' || field === 'mobileImage')
          ? 'Ukuran gambar maksimal 5 MiB.'
          : field === 'linkUrl' && codes.includes('MAX_LENGTH') ? 'Link tujuan maksimal 2.048 karakter.'
          : `${fieldLabels[field]} tidak valid. Periksa isian dan coba lagi.`
      }
      uncertain.value = error instanceof BannerSaveUnconfirmed || status === undefined || status >= 500 || status === 408
      formError.value = cmsAccessError(status) || (uncertain.value
        ? 'Hasil simpan belum dapat dipastikan. Periksa banner tersimpan sebelum mencoba lagi.'
        : Object.values(errors).some(Boolean) ? '' : status === 413 && !detail
          ? 'Total upload banner melebihi 11 MiB.'
          : 'Banner gagal disimpan. Periksa isian dan gambar lalu coba lagi.')
    } finally {
      busy.value = false
    }
  }

  return {
    stored, title, description, linkUrl, mobileAlt, removing, errors, formError, busy, dirty, uncertain,
    desktopFile: desktop.file, mobileFile: mobile.file, desktopUrl, mobileUrl, chooseDesktop, chooseMobile,
    cancelMobile, removeMobile, reset, save, checking, reviewed, reviewError, reviewSaved, allowRetry,
  }
}

export type BannerForm = ReturnType<typeof useBannerForm>