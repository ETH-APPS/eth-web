import axios from 'axios'
import { toast } from 'vue-sonner'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { ApiErrorResponse } from '#shared/types/api'
import type { CmsRmbRateSettings, UpdateRmbRatePayload } from '#shared/types/rmb-rate'
import { getRmbRateSettings, updateRmbRateSettings } from '~/services/api/rmbRate'

const settingsKey = ['rmb-rate', 'settings'] as const
const maxMargin = 2_147_483_647

function failure(error: unknown) {
  const response = axios.isAxiosError<ApiErrorResponse>(error) ? error.response : undefined
  return { status: response?.status, detail: response?.data?.data?.error ?? response?.data?.error }
}

function accessMessage(status: number | undefined) {
  if (status === 401) return 'Sesi berakhir. Silakan masuk kembali.'
  if (status === 403) return 'Akun ini tidak memiliki akses CMS. Periksa izin sebelum mencoba lagi.'
  return ''
}

export function useRmbRateSettings() {
  const { $api } = useNuxtApp()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: settingsKey,
    queryFn: ({ signal }) => getRmbRateSettings($api, signal),
    retry: false,
  })
  const mutation = useMutation({
    mutationFn: (input: UpdateRmbRatePayload) => updateRmbRateSettings($api, input),
    retry: false,
    networkMode: 'always',
    onSuccess: async (saved) => {
      // An older GET must not overwrite the confirmed PATCH result in cache.
      await queryClient.cancelQueries({ queryKey: settingsKey, exact: true })
      queryClient.setQueryData(settingsKey, saved)
    },
  })

  const marginInput = ref('')
  const baseline = shallowRef<{ margin: number, version: number } | null>(null)
  const submitMessage = ref('')
  const submitError = ref('')
  const serverFieldError = ref('')
  const reloadRequired = ref(false)
  const isReloading = ref(false)
  const submitAccessStatus = ref<number>()
  const marginValue = computed(() => {
    const raw = marginInput.value.trim()
    return /^[0-9]+$/.test(raw) && Number(raw) <= maxMargin ? Number(raw) : null
  })
  const isDirty = computed(() => baseline.value !== null && marginValue.value !== baseline.value.margin)
  const fieldError = computed(() => serverFieldError.value || (baseline.value && marginValue.value === null
    ? (marginInput.value.trim() ? 'Masukkan rupiah bulat antara 0 dan 2.147.483.647.' : 'Margin wajib diisi.')
    : ''))
  const loadStatus = computed(() => failure(query.error.value).status)
  const loadError = computed(() => query.error.value
    ? accessMessage(loadStatus.value) || 'Pengaturan kurs gagal dimuat. Coba muat ulang.'
    : '')
  const accessStatus = computed(() => submitAccessStatus.value ?? loadStatus.value)
  const accessDenied = computed(() => accessStatus.value === 401 || accessStatus.value === 403)
  const canSave = computed(() => baseline.value !== null && isDirty.value && !fieldError.value
    && !mutation.isPending.value && !isReloading.value && !reloadRequired.value && !accessDenied.value)

  function adopt(settings: CmsRmbRateSettings, keepInput = false) {
    baseline.value = { margin: settings.marginRupiah, version: settings.marginVersion }
    if (!keepInput) marginInput.value = String(settings.marginRupiah)
  }

  watch(query.data, (settings) => {
    if (settings && !isDirty.value && !reloadRequired.value && !mutation.isPending.value && !isReloading.value)
      adopt(settings)
  }, { immediate: true })

  function edit(value: string) {
    marginInput.value = value
    serverFieldError.value = ''
    submitMessage.value = ''
    if (!reloadRequired.value && !accessDenied.value) submitError.value = ''
  }

  async function reload() {
    if (isReloading.value || mutation.isPending.value) return
    isReloading.value = true
    const keepInput = isDirty.value
    try {
      const result = await query.refetch()
      if (!result.isSuccess) return
      adopt(result.data, keepInput)
      reloadRequired.value = false
      submitAccessStatus.value = undefined
      submitError.value = ''
      serverFieldError.value = ''
      submitMessage.value = keepInput ? 'Versi terbaru dimuat. Tinjau margin tersimpan dan input Anda sebelum menyimpan.' : ''
    } finally {
      isReloading.value = false
    }
  }

  async function save() {
    if (!canSave.value || marginValue.value === null || !baseline.value) return
    submitMessage.value = ''
    submitError.value = ''
    try {
      const saved = await mutation.mutateAsync({
        marginRupiah: marginValue.value,
        expectedVersion: baseline.value.version,
      })
      adopt(saved)
      toast.success('Margin kurs berhasil disimpan.')
      void queryClient.invalidateQueries({ queryKey: settingsKey, exact: true })
    } catch (error) {
      const { status, detail } = failure(error)
      if (status === 409 && detail?.code === 'RMB_MARGIN_VERSION_CONFLICT') {
        reloadRequired.value = true
        submitError.value = 'Margin telah diubah oleh staf lain. Muat ulang versi server dan tinjau perubahan sebelum menyimpan lagi.'
      } else if (status === 400 && detail?.fields?.marginRupiah?.length) {
        serverFieldError.value = 'API menolak margin ini. Periksa kembali nilai rupiah bulat yang dimasukkan.'
      } else if (status === 401 || status === 403) {
        submitAccessStatus.value = status
        submitError.value = accessMessage(status)
      } else if (status === undefined || status >= 500) {
        reloadRequired.value = true
        submitError.value = 'Penyimpanan belum dapat dikonfirmasi. Muat ulang versi server untuk memeriksa margin tersimpan sebelum mencoba lagi.'
      } else {
        submitError.value = 'Margin gagal disimpan. Periksa isian lalu coba lagi.'
      }
      toast.error(serverFieldError.value || submitError.value)
    }
  }

  return {
    settings: query.data, isLoading: query.isPending, isFetching: query.isFetching,
    isSaving: mutation.isPending, isReloading, marginInput, marginValue, fieldError,
    submitError, submitMessage, loadError, accessStatus, canSave,
    edit, reload, save,
  }
}
