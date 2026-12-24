<script setup lang="ts">
import googleLogo from '~/assets/images/marketing/google.png'
import type { TestimonialPhoto } from '~/data/homeGoogleReviews'

const props = defineProps<{
  name: string
  reviewSource: string
  content: string
  avatar: string
  stars: number
  reviewUrl: string
  photo?: TestimonialPhoto
  isMarqueeCopy?: boolean
}>()

const emit = defineEmits<{
  openPhoto: [photo: TestimonialPhoto, name: string]
}>()

const avatarFailed = ref(false)
const avatarImage = useTemplateRef<HTMLImageElement>('avatarImage')

onMounted(() => {
  // A lazy-loaded avatar can fail before its section is hydrated.
  if (avatarImage.value?.complete && avatarImage.value.naturalWidth === 0) {
    avatarFailed.value = true
  }
})

// Foto profil Google (lh3.googleusercontent.com): "-rp" = PNG, "-rw" = WebP.
// Avatar tampil 40px, jadi s80 sudah cukup tajam untuk layar retina.
// Kalau pola URL-nya tidak cocok, URL dipakai apa adanya (aman).
const optimizedAvatar = computed(() => {
  if (!props.avatar.includes('googleusercontent.com')) {
    return props.avatar
  }

  return props.avatar.replace(/=s\d+-c-rp-/, '=s80-c-rw-')
})
</script>

<template>
  <article
    class="flex w-[min(350px,calc(100vw_-_32px))] shrink-0 flex-col rounded-2xl border border-border-300 bg-bg-0 p-4"
  >
    <div class="flex items-start gap-3">
      <img
        v-if="!avatarFailed"
        ref="avatarImage"
        :src="optimizedAvatar"
        alt=""
        width="40"
        height="40"
        loading="lazy"
        decoding="async"
        class="size-10 shrink-0 rounded-xl object-cover"
        @error="avatarFailed = true"
      >
      <div v-else class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 font-semibold text-primary-500" aria-hidden="true">
        {{ name.charAt(0).toUpperCase() }}
      </div>

      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="truncate text-[16px] font-medium leading-tight text-text-secondary">
              {{ name }}
            </h3>
            <!-- <p class="mt-1 text-[12px] font-normal text-text-disable">
              {{ reviewSource }}
            </p> -->
          </div>
          <a
            :href="reviewUrl"
            target="_blank"
            rel="noopener noreferrer nofollow"
            title="Lihat di Google Maps"
            :tabindex="isMarqueeCopy ? -1 : undefined"
            :aria-label="`Baca ulasan ${name} di Google Maps`"
            class="shrink-0 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            @mousedown="isMarqueeCopy && $event.preventDefault()"
          >
            <img :src="googleLogo" alt="Google" width="24" height="24" loading="lazy" class="size-6 object-contain">
          </a>
        </div>

        <div class="mt-1.5 flex items-center justify-between gap-4">
          <div
            class="flex items-center gap-0.5"
            role="img"
            :aria-label="`Rating ${stars} dari 5`"
          >
            <!-- Path bintang didefinisikan sekali sebagai <symbol id="testimonial-star"> di
                 sections/Testimonials.vue; di sini hanya direferensikan supaya HTML marquee (×3) tetap kecil -->
            <svg
              v-for="star in 5"
              :key="star"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              :fill="star <= stars ? 'currentColor' : 'none'"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              :class="star <= stars ? 'text-[#fbbf24]' : 'text-border-300'"
              aria-hidden="true"
            >
              <use href="#testimonial-star" />
            </svg>
          </div>
        </div>

        <p class="mt-3 line-clamp-4 text-[13px] font-normal leading-[1.45] whitespace-pre-line text-text-tertiary">
          {{ content }}
        </p>
      </div>
    </div>

    <div v-if="photo" class="mt-auto pt-3">
      <button
        type="button"
        aria-haspopup="dialog"
        :aria-label="`Perbesar foto ulasan ${name}`"
        :tabindex="isMarqueeCopy ? -1 : undefined"
        class="block aspect-[3/2] w-32 cursor-zoom-in overflow-hidden rounded-lg border border-border-300 bg-bg-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
        @mousedown="isMarqueeCopy && $event.preventDefault()"
        @click="emit('openPhoto', photo, name)"
      >
        <img
          :src="photo.src"
          :width="photo.width"
          :height="photo.height"
          alt=""
          loading="lazy"
          decoding="async"
          class="size-full object-cover"
        >
      </button>
    </div>
  </article>
</template>
