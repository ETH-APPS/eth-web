import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import type { CmsUser } from '#shared/types/auth'
import type { SaveCmsProfile, UpdateCmsProfile } from '#shared/types/profile'
import { saveCmsProfile } from '~/services/api/profile'
import { cmsAccessError, cmsApiFailure } from '~/utils/api-error'

type ProfileField = 'firstName' | 'lastName' | 'slug' | 'jobTitle' | 'bio' | 'linkedinUrl'
const fields: ProfileField[] = ['firstName', 'lastName', 'slug', 'jobTitle', 'bio', 'linkedinUrl']
const fieldLabels: Record<ProfileField, string> = { firstName: 'Nama depan', lastName: 'Nama belakang', slug: 'Slug penulis', jobTitle: 'Jabatan', bio: 'Bio', linkedinUrl: 'LinkedIn' }
const lengths = { firstName: 100, lastName: 100, slug: 180, jobTitle: 120, bio: 2000, linkedinUrl: 2048 }

function values(user: CmsUser) {
  return {
    firstName: user.firstName, lastName: user.lastName ?? '',
    slug: user.authorProfile?.slug ?? '',
    jobTitle: user.authorProfile?.jobTitle ?? '', bio: user.authorProfile?.bio ?? '',
    linkedinUrl: user.authorProfile?.linkedinUrl ?? '',
  }
}

export function useCmsProfile() {
  const { $api } = useNuxtApp()
  const session = useUserSession()
  const queryClient = useQueryClient()
  const query = useCmsProfileQuery()
  const queryKey = query.queryKey
  const mutation = useMutation({ mutationFn: (input: SaveCmsProfile) => saveCmsProfile($api, input), retry: false, networkMode: 'always' })
  const form = reactive<Record<ProfileField, string>>({ firstName: '', lastName: '', slug: '', jobTitle: '', bio: '', linkedinUrl: '' })
  const baseline = shallowRef<CmsUser>()
  const avatarFile = shallowRef<File>()
  const avatarPreview = ref('')
  const removeAvatar = ref(false)
  const fieldErrors = reactive<Partial<Record<ProfileField | 'avatar', string>>>({})
  const submitError = ref('')
  const submitMessage = ref('')
  const accessStatus = ref<number>()
  const reloadRequired = ref(false)
  const isReloading = ref(false)
  const review = ref(false)
  const changes = computed<UpdateCmsProfile>(() => {
    if (!baseline.value) return {}
    const previous = values(baseline.value)
    const payload: UpdateCmsProfile = {}
    if (form.firstName.trim() !== previous.firstName) payload.firstName = form.firstName.trim()
    if ((form.lastName.trim() || null) !== (previous.lastName || null)) payload.lastName = form.lastName.trim() || null
    if (baseline.value.authorProfile) {
      const author: NonNullable<UpdateCmsProfile['authorProfile']> = {}
      for (const field of ['slug', 'jobTitle', 'bio', 'linkedinUrl'] as const)
        if (form[field].trim() !== previous[field]) author[field] = form[field].trim()
      if (Object.keys(author).length) payload.authorProfile = author
    }
    if (removeAvatar.value) payload.removeAvatar = true
    return payload
  })
  const dirty = computed(() => Object.keys(changes.value).length > 0 || !!avatarFile.value)
  const busy = computed(() => mutation.isPending.value || isReloading.value)
  const denied = computed(() => [401, 403].includes(accessStatus.value ?? 0))
  const canSave = computed(() => !!baseline.value && dirty.value && !busy.value && !denied.value && !reloadRequired.value)
  const loadError = computed(() => query.error.value ? cmsAccessError(cmsApiFailure(query.error.value).status) || 'Profil gagal dimuat. Coba muat ulang.' : '')
  const previewUrl = computed(() => avatarPreview.value || (removeAvatar.value ? '' : baseline.value?.avatarUrl ?? ''))

  function clearAvatar() {
    if (avatarPreview.value) URL.revokeObjectURL(avatarPreview.value)
    avatarPreview.value = ''
    avatarFile.value = undefined
  }
  function adopt(user: CmsUser, keepInput = false) {
    baseline.value = user
    if (!keepInput) {
      Object.assign(form, values(user))
      clearAvatar()
      removeAvatar.value = false
    }
  }
  watch(query.data, user => {
    if (user && !dirty.value && !busy.value && !reloadRequired.value) adopt(user)
  }, { immediate: true })
  watch(query.error, error => { if (error) accessStatus.value = cmsApiFailure(error).status })
  onBeforeUnmount(clearAvatar)

  function edit(field: ProfileField, value: string) {
    form[field] = value
    delete fieldErrors[field]
    submitMessage.value = ''
    if (!reloadRequired.value && !denied.value) submitError.value = ''
  }
  function selectAvatar(file?: File) {
    if (!file || busy.value || denied.value) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      fieldErrors.avatar = 'Pilih gambar JPEG, PNG, atau WebP.'
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      fieldErrors.avatar = 'Ukuran foto maksimal 5 MiB.'
      return
    }
    clearAvatar()
    avatarFile.value = file
    avatarPreview.value = URL.createObjectURL(file)
    removeAvatar.value = false
    delete fieldErrors.avatar
    submitMessage.value = ''
  }
  function resetAvatar() {
    clearAvatar()
    removeAvatar.value = false
    delete fieldErrors.avatar
  }
  function deleteAvatar() {
    clearAvatar()
    removeAvatar.value = !!baseline.value?.avatarUrl
    delete fieldErrors.avatar
    submitMessage.value = ''
  }
  function validate() {
    for (const key of [...fields, 'avatar'] as const) delete fieldErrors[key]
    for (const field of fields) {
      const value = form[field].trim()
      const changed = field === 'firstName' || field === 'lastName'
        ? Object.hasOwn(changes.value, field)
        : Object.hasOwn(changes.value.authorProfile ?? {}, field)
      if (!changed) continue
      if (field === 'firstName' && [...value].length < 2) fieldErrors[field] = 'Nama depan minimal 2 karakter.'
      else if ((field === 'jobTitle' || field === 'bio') && !value) fieldErrors[field] = `${fieldLabels[field]} wajib diisi.`
      else if ([...value].length > lengths[field]) fieldErrors[field] = `${fieldLabels[field]} maksimal ${lengths[field].toLocaleString('id-ID')} karakter.`
      else if (field === 'slug' && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) fieldErrors.slug = 'Gunakan huruf kecil, angka, dan tanda hubung, misalnya widya-nuraini.'
      else if (field === 'linkedinUrl' && value && !/^https:\/\/(?:www\.)?linkedin\.com\/in\/[^\s\\]+$/i.test(value)) fieldErrors[field] = 'Gunakan URL HTTPS profil LinkedIn, misalnya https://www.linkedin.com/in/nama/.'
    }
    return !Object.keys(fieldErrors).length
  }
  async function reload() {
    if (busy.value) return
    const keep = dirty.value
    isReloading.value = true
    try {
      const result = await query.refetch()
      if (!result.isSuccess) return
      adopt(result.data, keep)
      reloadRequired.value = false
      accessStatus.value = undefined
      review.value = keep
      submitError.value = ''
      submitMessage.value = keep ? 'Profil tersimpan sudah dimuat. Isian Anda tetap dipertahankan; tinjau sebelum menyimpan lagi.' : ''
    } finally { isReloading.value = false }
  }
  function discard() {
    if (!baseline.value || busy.value || !confirm('Buang perubahan profil yang belum disimpan?')) return
    adopt(baseline.value)
    for (const key of [...fields, 'avatar'] as const) delete fieldErrors[key]
    submitError.value = ''
    submitMessage.value = ''
    review.value = false
  }
  async function save() {
    if (!canSave.value || !validate()) return
    submitError.value = ''
    submitMessage.value = ''
    try {
      const saved = await mutation.mutateAsync({ profile: changes.value, avatar: avatarFile.value })
      await queryClient.cancelQueries({ queryKey: queryKey.value, exact: true })
      queryClient.setQueryData(queryKey.value, saved)
      adopt(saved)
      review.value = false
      submitMessage.value = 'Profil berhasil disimpan.'
      toast.success(submitMessage.value)
      // The BFF already updated the session summary; this only refreshes UI.
      try { await session.fetch() } catch { submitMessage.value = 'Profil berhasil disimpan. Muat ulang halaman untuk memperbarui nama di header.' }
    } catch (error) {
      const { status, detail } = cmsApiFailure(error)
      if (status === 401 || status === 403) {
        accessStatus.value = status
        submitError.value = cmsAccessError(status)
      } else if (status === 409 && detail?.code === 'AUTHOR_SLUG_CONFLICT') {
        fieldErrors.slug = 'Slug sudah digunakan atau disimpan sebagai URL lama. Pilih slug lain.'
      } else if (status === 409 && detail?.code === 'AUTHOR_PROFILE_REQUIRED') {
        submitError.value = 'Profil penulis belum tersedia. Hubungi pengelola CMS sebelum mengubah jabatan, bio, atau LinkedIn.'
      } else if (status === 400 && detail?.fields) {
        for (const [path, codes] of Object.entries(detail.fields)) {
          const field = path.replace(/^profile\./, '').replace(/^authorProfile\./, '')
          if (field === 'avatar') fieldErrors.avatar = codes.includes('MAX_SIZE') ? 'Ukuran foto maksimal 5 MiB.' : 'Foto ditolak API. Pilih gambar JPEG, PNG, atau WebP yang valid.'
          else if (fields.includes(field as ProfileField)) fieldErrors[field as ProfileField] = `${fieldLabels[field as ProfileField]} ditolak API. Periksa isi dan batas panjangnya.`
        }
        submitError.value = 'Periksa isian yang ditandai. Perubahan belum disimpan.'
      } else if (status === 413) {
        fieldErrors.avatar = 'Ukuran unggahan terlalu besar. Pilih foto maksimal 5 MiB.'
      } else if (detail?.code === 'AVATAR_STORAGE_UNAVAILABLE') {
        submitError.value = 'Foto belum dapat diunggah. Isian tetap tersedia; coba simpan kembali setelah layanan pulih.'
      } else if (status === undefined || status >= 500) {
        reloadRequired.value = true
        submitError.value = 'Penyimpanan belum dapat dikonfirmasi. Muat ulang profil tersimpan sebelum mencoba lagi.'
      } else submitError.value = 'Profil gagal disimpan. Periksa isian lalu coba lagi.'
      toast.error(submitError.value || fieldErrors.avatar || 'Profil gagal disimpan.')
    }
  }
  return {
    user: query.data, form, baseline, avatarFile, avatarPreview, removeAvatar, previewUrl,
    fieldErrors, submitError, submitMessage, loadError, accessStatus, reloadRequired, review,
    dirty, busy, isLoading: query.isPending, isSaving: mutation.isPending, canSave,
    edit, selectAvatar, resetAvatar, deleteAvatar, reload, discard, save,
  }
}
