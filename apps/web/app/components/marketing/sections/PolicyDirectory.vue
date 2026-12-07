<script setup lang="ts">
import { ChevronRight, ListChecks, Package, ShieldUser } from 'lucide-vue-next'
import { generalTermsSlug, policyNavigation, policyPath } from '~/constants/policyDocuments'

defineProps<{ title: string, description: string }>()

function policyIcon(slug: string) {
  if (slug === generalTermsSlug) return ListChecks
  if (slug === 'privacy-policy') return ShieldUser
  return Package
}
</script>

<template>
  <section class="bg-bg-0 py-8 sm:py-10 lg:py-12">
    <UiContainer class="md:max-lg:w-[calc(100%-3rem)]">
      <nav aria-label="Breadcrumb" class="flex flex-wrap items-center gap-2 text-[11px] text-text-disable">
        <NuxtLink to="/" class="inline-flex min-h-11 items-center hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:min-h-0">
          Beranda
        </NuxtLink>
        <ChevronRight :size="13" aria-hidden="true" class="shrink-0 text-text-secondary" />
        <span aria-current="page" class="font-medium text-primary-700">{{ title }}</span>
      </nav>

      <header class="mx-auto mt-5 max-w-[820px] text-center lg:mt-16">
        <h1 class="text-[28px] font-semibold leading-tight text-primary-500 lg:text-[34px]">
          {{ title }}
        </h1>
        <p class="mt-4 text-[16px] leading-[1.4] text-text-tertiary lg:text-[20px]">
          {{ description }}
        </p>
      </header>

      <div class="mt-10 space-y-6 lg:mt-16 lg:space-y-5">
        <section
          v-for="(group, index) in policyNavigation"
          :key="group.label"
          :aria-labelledby="`policy-directory-group-${index}`"
        >
          <h2 :id="`policy-directory-group-${index}`" class="mb-3 text-[18px] font-medium text-text-secondary lg:text-[22px]">
            {{ group.label }}
          </h2>
          <ul class="grid gap-2 md:grid-cols-2 lg:grid-cols-3 lg:gap-5">
            <li v-for="item in group.items" :key="item.slug" class="min-w-0">
              <NuxtLink
                :to="policyPath(item.slug)"
                class="group flex min-h-14 w-full items-center gap-3 rounded-xl border border-transparent px-4 py-3 text-[15px] text-text-secondary transition-[border-color,box-shadow,color] hover:border-border-200 hover:text-primary-500 hover:shadow-md focus-visible:border-border-200 focus-visible:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 motion-reduce:transition-none lg:px-5 lg:text-[16px]"
              >
                <component :is="policyIcon(item.slug)" :size="21" :stroke-width="1.8" aria-hidden="true" class="shrink-0 text-text-tertiary" />
                <span class="min-w-0 flex-1">{{ item.title }}</span>
                <ChevronRight :size="15" aria-hidden="true" class="shrink-0 text-text-tertiary group-hover:text-primary-500 group-focus-visible:text-primary-500 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-visible:opacity-100" />
              </NuxtLink>
            </li>
          </ul>
        </section>
      </div>
    </UiContainer>
  </section>
</template>