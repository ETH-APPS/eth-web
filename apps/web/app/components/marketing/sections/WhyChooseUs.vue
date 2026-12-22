
<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import handPackageIcon from '~/assets/icons/hand-package.png'
import headsetIcon from '~/assets/icons/headset.png'
import paymentIcon from '~/assets/icons/payment.png'
import routeIcon from '~/assets/icons/route.png'
import trackingIcon from '~/assets/icons/tracking-24-7.png'
import warehouseIcon from '~/assets/icons/warehouse.png'
import rriLogo from '~/assets/images/brand/rri.webp'
import tribunnewsLogo from '~/assets/images/marketing/Tribunnews.webp'

const benefits = [
  {
    title: 'Biaya Transparan',
    icon: paymentIcon,
    description:
      'Tarif All-In yang ditawarkan di awal bersifat final. Tidak ada biaya siluman, surcharge mendadak, atau komisi tersembunyi saat barang tiba di Indonesia.',
  },
  {
    title: 'Asuransi & Garansi',
    icon: handPackageIcon,
    description:
      'Setiap pengiriman kargo dilindungi asuransi menyeluruh. Kami memberikan jaminan ganti rugi 100% untuk keamanan aset dan stok barang bisnis Anda.',
  },
  {
    title: 'Bea Cukai Bebas Repot',
    icon: routeIcon,
    description:
      'Tim ahli clearance kami mengurus seluruh administrasi, pajak import, hingga dokumen kepabeanan resmi sehingga kargo Anda masuk dengan aman dan legal.',
  },
  {
    title: 'Gudang Strategis',
    icon: warehouseIcon,
    description:
      'Fasilitas gudang konsolidasi di titik-titik strategis China untuk mempermudah penerimaan barang dari supplier, inspeksi QC, serta konsolidasi kargo.',
  },
  {
    title: 'Live Tracking 24/7',
    icon: trackingIcon,
    description:
      'Pantau status keberangkatan kapal, posisi kontainer, hingga estimasi waktu tiba secara real-time melalui sistem tracking terintegrasi kami.',
  },
  {
    title: 'Dukungan Tim Profesional',
    icon: headsetIcon,
    description:
      'Nikmati layanan personal dari tim kami yang siap memberikan update berkala dan solusi cepat untuk setiap kebutuhan impor bisnis Anda.',
  },
]

const mediaOutlets = [
  {
    name: 'Tribunnews.com',
    image: tribunnewsLogo,
    width: 512,
    height: 125,
    url: 'https://www.tribunnews.com/bisnis/2024/05/29/membongkar-peluang-emas-jelajahi-bisnis-import-barang-dari-china-jadi-lebih-mudah',
  },
  {
    name: 'RRI (Radio Republik Indonesia)',
    image: rriLogo,
    width: 320,
    height: 320,
    url: 'https://rri.co.id/ekonomi/bisnis/2981689/impor-bahan-baku-dari-china-ini-yang-perlu-disiapkan-pelaku-usaha',
  },
]

const isPressMarquee = mediaOutlets.length > 4

const pressTrackStyle = {
  '--press-mobile-width': `${mediaOutlets.length * 150}%`,
  '--press-desktop-width': `${mediaOutlets.length * 75}%`,
  '--press-tile-width': `${100 / mediaOutlets.length}%`,
}

const carouselRef = ref<HTMLElement | null>(null)
const activeIndex = ref(0)
let observer: IntersectionObserver | undefined

function getStep() {
  const items = carouselRef.value?.children

  if (!items || items.length < 2)
    return 0

  return (items[1] as HTMLElement).offsetLeft - (items[0] as HTMLElement).offsetLeft
}

function goToBenefit(index: number) {
  const carousel = carouselRef.value
  const step = getStep()

  if (!carousel || !step)
    return

  const targetIndex = Math.min(Math.max(index, 0), benefits.length - 1)

  carousel.scrollTo({
    left: targetIndex * step,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  })
}

onMounted(() => {
  const carousel = carouselRef.value

  if (!carousel)
    return

  const items = Array.from(carousel.children)

  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting)
        activeIndex.value = items.indexOf(entry.target)
    }
  }, { root: carousel, threshold: 0.6 })

  items.forEach(item => observer?.observe(item))
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<template>
  <section
    id="why-us"
    aria-labelledby="why-us-title"
    class="bg-bg-100"
  >
    <UiContainer class="py-12">
      <div class="text-center">
        <h2
          id="why-us-title"
          class="text-[24px] font-semibold leading-tight text-primary-500 lg:text-[32px]"
        >
          Mengapa Memilih ETH Cargo?
        </h2>

        <p class="mx-auto mt-4 hidden max-w-[850px] text-[16px] leading-[1.5] text-text-secondary md:block lg:text-lg">
          Kami memahami bahwa efisiensi biaya dan kepastian pengiriman adalah kunci
          keberlanjutan bisnis Anda. ETH Cargo menghadirkan solusi pengiriman B2B yang
          transparan, aman, dan tepat waktu.
        </p>
      </div>

      <div
        ref="carouselRef"
        role="group"
        aria-roledescription="carousel"
        aria-label="Keunggulan ETH Cargo"
        class="-mx-1 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-1 pb-3 pt-1 [scrollbar-width:none] md:mx-auto md:mt-9 md:grid md:snap-none md:grid-cols-2 md:gap-x-6 md:gap-y-6 md:overflow-visible md:p-0 lg:grid-cols-3 lg:gap-x-9 lg:gap-y-7 [&::-webkit-scrollbar]:hidden"
      >
        <article
          v-for="(benefit, index) in benefits"
          :key="benefit.title"
          :aria-label="`${index + 1} dari ${benefits.length}`"
          class="w-full shrink-0 snap-center rounded-2xl border border-border-200 px-5 pb-6 pt-5 shadow-md md:w-auto md:shrink lg:px-4 lg:pb-8 lg:pt-4"
        >
          <div class="flex items-center gap-3">
            <span class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-500">
              <img :src="benefit.icon" alt="" width="28" height="28" class="size-7 object-contain">
            </span>

            <h3 class="text-[20px] font-medium leading-tight text-text-secondary lg:text-[17px]">
              {{ benefit.title }}
            </h3>
          </div>

          <p class="mt-4 border-t border-border-200 pt-4 text-[16px] leading-[1.5] text-slate-600 lg:text-[11.5px] lg:leading-[1.45]">
            {{ benefit.description }}
          </p>
        </article>
      </div>

      <div class="mt-6 flex items-center justify-center gap-8 md:hidden">
        <button
          type="button"
          aria-label="Keunggulan sebelumnya"
          :disabled="activeIndex === 0"
          class="grid size-11 place-items-center rounded-xl bg-primary-500 text-white transition-[background-color,opacity] hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-40"
          @click="goToBenefit(activeIndex - 1)"
        >
          <ChevronLeft :size="22" :stroke-width="2" aria-hidden="true" />
        </button>

        <p
          class="min-w-[64px] text-center text-[20px] font-normal tabular-nums text-text-tertiary"
          aria-live="polite"
        >
          <span class="font-semibold text-primary-500">{{ activeIndex + 1 }}</span>
          / {{ benefits.length }}
        </p>

        <button
          type="button"
          aria-label="Keunggulan berikutnya"
          :disabled="activeIndex === benefits.length - 1"
          class="grid size-11 place-items-center rounded-xl bg-primary-500 text-white transition-[background-color,opacity] hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-40"
          @click="goToBenefit(activeIndex + 1)"
        >
          <ChevronRight :size="22" :stroke-width="2" aria-hidden="true" />
        </button>
      </div>

      <div class="mt-20 text-center lg:mt-24">
        <p class="text-[20px] font-medium text-text-tertiary">
          Diliput oleh
        </p>

        <div
          class="mt-7"
          role="group"
          aria-label="Media yang meliput ETH Cargo"
        >
          <!-- Marquee: hanya grup pertama yang bisa diakses keyboard/screen reader -->
          <div v-if="isPressMarquee" class="press-marquee overflow-hidden">
            <div class="press-track" :style="pressTrackStyle">
              <div
                v-for="group in 3"
                :key="group"
                class="press-group"
                :aria-hidden="group > 1 ? 'true' : undefined"
              >
                <div
                  v-for="outlet in mediaOutlets"
                  :key="`${group}-${outlet.name}`"
                  class="press-tile flex min-w-0 items-center justify-center px-2 lg:px-3"
                >
                  <a
                    :href="outlet.url"
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    :tabindex="group > 1 ? -1 : undefined"
                    :aria-label="`Baca liputan ETH Cargo di ${outlet.name}`"
                    class="block w-full max-w-[230px] rounded transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                  >
                    <img
                      :src="outlet.image"
                      alt=""
                      :width="outlet.width"
                      :height="outlet.height"
                      loading="lazy"
                      class="aspect-[512/125] h-auto w-full object-contain"
                    >
                  </a>
                </div>
              </div>
            </div>
          </div>

          <!-- Static: digunakan jika outlet <= 4 -->
          <div v-else class="flex flex-wrap items-center justify-center gap-x-4 gap-y-6 px-4 sm:px-6">
            <div
              v-for="outlet in mediaOutlets"
              :key="outlet.name"
              class="flex w-[calc(50%-0.5rem)] min-w-0 max-w-[230px] items-center justify-center lg:w-[calc(25%-0.75rem)]"
            >
              <a
                :href="outlet.url"
                target="_blank"
                rel="noopener noreferrer nofollow"
                :aria-label="`Baca liputan ETH Cargo di ${outlet.name}`"
                class="block w-full max-w-[230px] rounded transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
              >
                <img
                  :src="outlet.image"
                  alt=""
                  :width="outlet.width"
                  :height="outlet.height"
                  loading="lazy"
                  class="block aspect-[512/125] h-auto w-full object-contain object-center"
                >
              </a>
            </div>
          </div>
        </div>
      </div>
    </UiContainer>
  </section>
</template>

<style scoped>
.press-track {
  display: flex;
  width: var(--press-mobile-width);
  animation: press-marquee 28s linear infinite;
  will-change: transform;
}

.press-group {
  display: flex;
  flex: 0 0 33.333333%;
}

.press-tile {
  flex: 0 0 var(--press-tile-width);
}

.press-marquee:hover .press-track {
  animation-play-state: paused;
}

@keyframes press-marquee {
  to {
    transform: translateX(-33.333333%);
  }
}

@media (min-width: 48rem) {
  .press-track {
    width: var(--press-desktop-width);
  }
}

@media (prefers-reduced-motion: reduce) {
  .press-track {
    animation: none;
  }
}
</style>
