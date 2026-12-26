<script setup lang="ts">
import { ArrowLeft, ImagePlus } from 'lucide-vue-next'
import { bannerImageAccept } from '~/composables/useBannerForm'

const props = defineProps<{ bannerId?: string }>()
const actions = useArticleBanners()
const { banners, isLoading, loadError, reloadBanners } = actions
const form = useBannerForm(actions)
const { title, description, desktopFile: image, desktopUrl: imageUrl, mobileUrl, mobileAlt,
  stored: banner, busy, dirty, errors, uncertain, checking, chooseDesktop, reset, save } = form
const inputClass = 'mt-1.5 block min-h-11 w-full rounded-lg border border-border-200 px-3 py-2.5 text-[13px] text-text-secondary outline-none placeholder:text-text-disable focus:border-primary-500'

watch(banners, (values) => {
  if (!props.bannerId || banner.value) return
  const saved = values.find(item => item.id === props.bannerId)
  if (saved) reset(saved)
}, { immediate: true })

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!busy.value && !dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnBeforeUnload))

function confirmDiscard() {
  return !busy.value && (!dirty.value || window.confirm('Perubahan banner belum disimpan. Tetap tinggalkan halaman?'))
}
onBeforeRouteLeave(confirmDiscard)
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || confirmDiscard())

async function submitBanner() {
  if (await save()) await navigateTo('/articles/banners')
}
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header>
      <NuxtLink to="/articles/banners" class="inline-flex min-h-11 items-center gap-2 rounded text-[13px] font-medium text-text-tertiary hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
        <ArrowLeft :size="16" aria-hidden="true" /> Daftar banner
      </NuxtLink>
      <h1 class="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.04em] text-text-secondary sm:text-[32px]">{{ bannerId ? 'Edit banner' : 'Buat banner' }}</h1>
    </header>

    <p v-if="bannerId && !banner && isLoading" role="status" class="text-[13px] text-text-tertiary">Memuat banner...</p>
    <div v-else-if="bannerId && !banner" class="text-[13px] text-text-secondary">
      <p role="alert">{{ loadError ? 'Banner gagal dimuat.' : 'Banner tidak ditemukan.' }}</p>
      <button v-if="loadError" type="button" class="min-h-11 text-primary-600 underline" @click="reloadBanners()">Muat ulang</button>
    </div>
    <div v-else class="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_365px]">
      <section class="min-w-0 rounded-xl border border-border-200 bg-bg-0" aria-labelledby="banner-preview-title">
        <div class="border-b border-border-200 px-4 py-4 sm:px-6">
          <h2 id="banner-preview-title" class="text-[16px] font-semibold text-text-secondary">Pratinjau banner artikel</h2>
        </div>
        <div class="p-3 2xl:p-5">
          <CmsBannerPreview :title="title.trim() || banner?.title || 'Judul banner'" :description="description.trim() || banner?.description || 'Deskripsi banner'" :image="image && imageUrl ? { url: imageUrl } : banner?.image" show-mobile-option :mobile-url="mobileUrl" :mobile-alt="mobileAlt" />
        </div>
      </section>

      <section class="min-w-0 rounded-xl border border-border-200 bg-bg-0" aria-labelledby="banner-form-title">
        <div class="border-b border-border-200 px-4 py-4 sm:px-6">
          <h2 id="banner-form-title" class="text-[16px] font-semibold text-text-secondary">Konten banner</h2>
        </div>
      <form novalidate class="space-y-4 p-4 sm:p-6" @submit.prevent="submitBanner">
        <p v-if="banner" class="text-[12px] text-text-tertiary">Perubahan banner ini berlaku pada semua artikel yang menggunakannya.</p>
        <fieldset :disabled="busy" class="min-w-0 space-y-4">
          <label class="block text-[12px] font-medium text-text-secondary">
            Judul banner
            <input v-model="title" type="text" required maxlength="180" :placeholder="banner ? undefined : 'Contoh: Siap untuk Transfer RMB?'" :class="inputClass" :aria-invalid="!!errors.title" :aria-describedby="errors.title ? 'banner-title-error' : undefined">
          </label>
          <p v-if="errors.title" id="banner-title-error" role="alert" class="text-[12px] text-error-600">{{ errors.title }}</p>

          <label class="block text-[12px] font-medium text-text-secondary">
            Deskripsi
            <textarea v-model="description" required maxlength="1000" rows="4" :class="[inputClass, 'resize-y']" :aria-invalid="!!errors.description" :aria-describedby="errors.description ? 'banner-description-error' : undefined" />
          </label>
          <p v-if="errors.description" id="banner-description-error" role="alert" class="text-[12px] text-error-600">{{ errors.description }}</p>

          <CmsBannerLinkField :form="form" />

          <div>
            <p class="text-[12px] font-medium text-text-secondary">Gambar banner</p>
            <input id="banner-image" type="file" :accept="bannerImageAccept" aria-label="Gambar banner" :aria-invalid="!!errors.image" :aria-describedby="errors.image ? 'banner-image-error' : undefined" class="peer sr-only" @change="chooseDesktop">
            <label for="banner-image" class="mt-1.5 flex min-h-24 cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border-300 p-4 text-center text-text-secondary peer-focus-visible:outline-2 peer-focus-visible:outline-primary-500">
              <img v-if="imageUrl" :src="imageUrl" alt="" class="h-16 max-w-full object-contain">
              <ImagePlus v-else :size="22" class="text-text-tertiary" aria-hidden="true" />
              <span class="max-w-full wrap-anywhere text-[12px] font-semibold">{{ image?.name ?? (banner ? 'Gambar saat ini' : 'Unggah gambar') }}</span>
              <span id="banner-image-help" class="text-[11px] text-text-tertiary">JPG, PNG, atau WebP · maksimal 5 MiB{{ banner ? '. Kosongkan jika tidak diganti.' : '' }}</span>
              <span class="cms-file-picker-label">Pilih file</span>
            </label>
            <p v-if="errors.image" id="banner-image-error" role="alert" class="mt-2 text-[12px] text-error-600">{{ errors.image }}</p>
          </div>
          <CmsBannerMobileFields :form="form" />
        </fieldset>

        <CmsBannerSaveFeedback :form="form" />

        <div class="flex justify-end">
          <button type="submit" :disabled="busy || uncertain || checking" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-primary-600 disabled:opacity-60">
            {{ busy ? 'Menyimpan...' : banner ? 'Simpan perubahan' : 'Simpan banner' }}
          </button>
        </div>
      </form>
      </section>
    </div>
  </div>
</template>
