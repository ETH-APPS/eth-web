<script setup lang="ts">
import { ChevronsDown } from 'lucide-vue-next'
import logo1688 from '~/assets/images/brand/1688.png'
import logoAlibaba from '~/assets/images/brand/alibaba.png'
import logoAlipay from '~/assets/images/brand/alipay.png'
import logoBankOfChina from '~/assets/images/brand/bank-of-china.png'
import logoTaobao from '~/assets/images/brand/taobao.png'
import logoWechatPay from '~/assets/images/brand/wechat-pay.png'
import { formatRmbRate } from '~/utils/rmbTransfer'

const brandLogos = [
  { name: 'Alipay', src: logoAlipay, widthClass: 'w-[140px]' },
  { name: 'Bank of China', src: logoBankOfChina, widthClass: 'w-[130px]' },
  { name: 'WeChat Pay', src: logoWechatPay, widthClass: 'w-[130px]' },
  { name: 'Taobao', src: logoTaobao, widthClass: 'w-[130px]' },
  { name: '1688', src: logo1688, widthClass: 'w-[95px]' },
  { name: 'Alibaba.com', src: logoAlibaba, widthClass: 'w-[160px]' },
]

const { pageRate } = useRmbRatePage()
</script>

<template>
  <section class="bg-bg-0 py-8 sm:py-12 lg:py-20">
    <UiContainer>
      <div class="grid grid-cols-1 items-start gap-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(390px,0.85fr)] lg:gap-10">
        <div class="min-w-0 lg:pt-4">
          <p class="text-[16px] font-normal text-primary-700 lg:text-[20px]">
            Layanan Pendukung
          </p>
          <h1 class="mt-1 text-[32px] font-semibold leading-tight text-primary-500 lg:mt-2 lg:text-[40px]">
            Jasa Transfer RMB
          </h1>
          <p class="mt-4 text-[16px] font-normal leading-[1.5] text-text-secondary lg:mt-7">
            Solusi pembayaran kilat dan aman untuk transaksi bisnis Anda ke China.
            Pembayaran langsung diteruskan ke rekening supplier (Bank of China),
            Alipay, WeChat Pay, hingga transaksi platform 1688, Taobao, dan Alibaba
            dengan kurs transparan.
          </p>

          <div class="mt-9 text-center">
            <p class="text-[14px] font-semibold text-primary-500">
              Kurs Estimasi RMB
            </p>
            <p class="mt-1 wrap-anywhere text-[22px] font-medium text-text-secondary">
              ¥ 1 = {{ pageRate ? formatRmbRate(pageRate.estimatedRate) : '—' }}
            </p>
          </div>

          <div class="brand-marquee -mx-4 mb-5 mt-12 overflow-hidden lg:hidden">
            <div class="brand-track">
              <ul
                v-for="copy in 2"
                :key="copy"
                class="brand-group"
                :aria-hidden="copy === 2 ? 'true' : undefined"
                :aria-label="copy === 1 ? 'Metode pembayaran transfer RMB' : undefined"
              >
                <li v-for="logo in brandLogos" :key="logo.name" class="flex h-14 shrink-0 items-center justify-center">
                  <img
                    :src="logo.src"
                    :alt="copy === 1 ? logo.name : ''"
                    class="h-auto max-h-8 max-w-[110px] object-contain"
                    :class="logo.widthClass"
                  >
                </li>
              </ul>
            </div>
          </div>

          <ul aria-label="Metode pembayaran transfer RMB" class="mx-auto mt-14 hidden max-w-[560px] grid-cols-3 gap-x-8 gap-y-6 lg:grid">
            <li
              v-for="logo in brandLogos"
              :key="logo.name"
              class="flex h-14 items-center justify-center"
            >
              <img
                :src="logo.src"
                :alt="logo.name"
                class="h-auto max-w-full object-contain"
                :class="logo.widthClass"
              >
            </li>
          </ul>

          <UiAnimatedArrowButton
            href="#rmb-transfer-workflow"
            variant="plain"
            class="mx-auto mt-12 hidden w-fit items-center gap-2 text-[16px] font-medium text-text-disable transition-colors hover:text-primary-500 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:flex"
          >
            Pelajari Prosedur Transfer RMB
            <template #trailing>
              <ChevronsDown :size="20" :stroke-width="1.8" aria-hidden="true" />
            </template>
          </UiAnimatedArrowButton>
        </div>

        <MarketingRmbTransferCalculatorCard form-id="rmb-calculator" id-prefix="rmb" heading-tag="h2" />

        <UiAnimatedArrowButton
          href="#rmb-transfer-workflow"
          variant="plain"
          class="mx-auto flex w-fit items-center gap-2 text-center text-[16px] font-medium italic text-text-disable transition-colors hover:text-primary-500 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:hidden"
        >
          Pelajari Prosedur Transfer RMB
          <template #trailing>
            <ChevronsDown :size="20" :stroke-width="1.8" aria-hidden="true" />
          </template>
        </UiAnimatedArrowButton>
      </div>
    </UiContainer>
  </section>
</template>

<style scoped>
.brand-track {
  display: flex;
  width: max-content;
  animation: brand-scroll 28s linear infinite;
}

.brand-group {
  display: flex;
  flex: none;
  align-items: center;
  gap: 1.75rem;
  padding-right: 1.75rem;
}

.brand-marquee:hover .brand-track {
  animation-play-state: paused;
}

@keyframes brand-scroll {
  to {
    transform: translateX(-50%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .brand-marquee {
    overflow-x: auto;
  }

  .brand-track {
    animation: none;
  }

  .brand-group[aria-hidden="true"] {
    display: none;
  }
}
</style>
