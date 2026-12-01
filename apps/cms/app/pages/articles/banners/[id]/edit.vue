<script setup lang="ts">
import { ArrowLeft, ImagePlus } from 'lucide-vue-next'
import type { ArticleBanner } from '#shared/types/article'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Edit banner | ETH Cargo CMS' })

const route = useRoute()
const { banners, isLoading, isUpdatingBanner, updateBanner } = useArticleBanners()
const bannerId = computed(() => String(route.params.id))
const banner = computed<ArticleBanner | undefined>(() => banners.value.find(item => item.id === bannerId.value))

const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp']
const maxImageBytes = 5 * 1024 * 1024
const inputClass = 'mt-1.5 block min-h-11 w-full rounded-lg border border-border-200 px-3 py-2.5 text-[13px] text-text-secondary outline-none placeholder:text-text-disable focus:border-primary-500'

const title = ref('')
const description = ref('')
const image = shallowRef<File>()
const imageUrl = ref('')
const imageError = ref('')
const formError = ref('')
const initialized = ref(false)

watch(banner, (value) => {
  if (!value || initialized.value) return
  title.value = value.title
  description.value = value.description
  initialized.value = true
}, { immediate: true })

function clearImage() {
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value)
  image.value = undefined
  imageUrl.value = ''
}

function chooseImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  clearImage()
  if (!acceptedImageTypes.includes(file.type) || file.size === 0 || file.size > maxImageBytes) {
    imageError.value = 'Pilih gambar JPG, PNG, atau WebP dengan ukuran maksimal 5 MB.'
    return
  }

  image.value = file
  imageUrl.value = URL.createObjectURL(file)
  imageError.value = ''
}

async function submitBanner() {
  if (isUpdatingBanner.value) return
  formError.value = ''

  if (!title.value.trim() || !description.value.trim()) {
    formError.value = 'Isi judul dan deskripsi banner.'
    return
  }

  try {
    await updateBanner(bannerId.value, {
      title: title.value.trim(),
      description: description.value.trim(),
      ...(image.value ? { image: image.value } : {}),
    })
  } catch {
    formError.value = 'Banner belum dapat disimpan. Periksa isian dan gambar lalu coba lagi.'
    return
  }

  await navigateTo('/articles/banners')
}

onBeforeUnmount(clearImage)
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header>
      <NuxtLink to="/articles/banners" class="inline-flex min-h-11 items-center gap-2 rounded text-[13px] font-medium text-text-tertiary hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
        <ArrowLeft :size="16" aria-hidden="true" /> Daftar banner
      </NuxtLink>
      <h1 class="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.04em] text-text-secondary sm:text-[32px]">Edit banner</h1>
    </header>

    <p v-if="isLoading" role="status" class="text-[13px] text-text-tertiary">Memuat banner...</p>
    <p v-else-if="!banner" role="alert" class="text-[13px] text-text-secondary">Banner tidak ditemukan.</p>
    <div v-else class="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_365px]">
      <section class="min-w-0 rounded-xl border border-border-200 bg-bg-0" aria-labelledby="banner-preview-title">
        <div class="border-b border-border-200 px-4 py-4 sm:px-6">
          <h2 id="banner-preview-title" class="text-[16px] font-semibold text-text-secondary">Pratinjau banner artikel</h2>
        </div>
        <div class="p-3 2xl:p-5">
          <CmsBannerPreview :title="title.trim() || banner.title" :description="description.trim() || banner.description" :image="imageUrl ? { url: imageUrl } : banner.image" />
        </div>
      </section>

      <section class="min-w-0 rounded-xl border border-border-200 bg-bg-0" aria-labelledby="banner-form-title">
        <div class="border-b border-border-200 px-4 py-4 sm:px-6">
          <h2 id="banner-form-title" class="text-[16px] font-semibold text-text-secondary">Konten banner</h2>
        </div>
        <form class="space-y-4 p-4 sm:p-6" @submit.prevent="submitBanner">
          <fieldset :disabled="isUpdatingBanner" class="min-w-0 space-y-4">
            <label class="block text-[12px] font-medium text-text-secondary">
              Judul banner
              <input v-model="title" type="text" required maxlength="180" :class="inputClass">
            </label>

            <label class="block text-[12px] font-medium text-text-secondary">
              Deskripsi
              <textarea v-model="description" required maxlength="1000" rows="4" :class="[inputClass, 'resize-y']" />
            </label>

            <div>
              <p class="text-[12px] font-medium text-text-secondary">Gambar banner</p>
              <input id="banner-image" type="file" :accept="acceptedImageTypes.join(',')" aria-label="Gambar banner" :aria-invalid="Boolean(imageError)" class="peer sr-only" @change="chooseImage">
              <label for="banner-image" class="mt-1.5 flex min-h-24 cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border-300 p-4 text-center text-text-secondary peer-focus-visible:outline-2 peer-focus-visible:outline-primary-500">
                <img v-if="imageUrl || banner.image" :src="imageUrl || banner.image.url" alt="" class="h-16 max-w-full object-contain">
                <ImagePlus v-else :size="22" class="text-text-tertiary" aria-hidden="true" />
                <span class="max-w-full wrap-anywhere text-[12px] font-semibold">{{ image?.name ?? 'Gambar saat ini' }}</span>
                <span class="text-[11px] text-text-tertiary">JPG, PNG, atau WebP, maksimal 5 MB. Kosongkan jika tidak diganti.</span>
                <span class="mt-1 inline-flex min-h-8 items-center rounded-md border border-border-200 px-3 text-[11px] font-medium text-primary-600">{{ image ? 'Ganti gambar' : 'Pilih file' }}</span>
              </label>
              <p v-if="imageError" role="alert" class="mt-2 text-[12px] text-primary-700">{{ imageError }}</p>
            </div>
          </fieldset>

          <p v-if="formError" role="alert" class="text-[12px] text-primary-700">{{ formError }}</p>

          <div class="flex justify-end">
            <button type="submit" :disabled="isUpdatingBanner" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-primary-600 disabled:cursor-wait disabled:opacity-60">
              {{ isUpdatingBanner ? 'Menyimpan...' : 'Simpan perubahan' }}
            </button>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>
