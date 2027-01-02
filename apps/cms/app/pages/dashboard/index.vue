<script setup lang="ts">
import { ArrowRight, FileText, Folder, Image, Plus, Tag, Zap } from 'lucide-vue-next'
import { dashboardControl, dashboardPanel, dashboardTags, dashboardTaxonomy } from '~/utils/dashboard'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'CMS Dashboard | ETH Cargo CMS' })

const { data, isPending, isError, isFetching, refetch } = useCmsDashboard()
const counts = [
  { key: 'articles', label: 'Total artikel', icon: FileText },
  { key: 'banners', label: 'Total banner', icon: Image },
  { key: 'categories', label: 'Kategori', icon: Folder },
  { key: 'tags', label: 'Tag', icon: Tag },
] as const
const actions = [
  { to: '/articles/create', label: 'Buat artikel', icon: Plus, primary: true },
  { to: '/articles/banners/create', label: 'Unggah banner', icon: Image },
  { to: { path: dashboardTaxonomy, query: { add: 'category' }, hash: '#kategori-artikel' }, label: 'Tambah kategori', icon: Folder },
  { to: { path: dashboardTaxonomy, query: { add: 'tag' }, hash: '#tag-artikel' }, label: 'Tambah tag', icon: Tag },
]
const number = new Intl.NumberFormat('id-ID')
const dots = ['bg-blue-500', 'bg-amber-500', 'bg-green-600', 'bg-purple-500', 'bg-yellow-500']
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-5">
    <header>
      <h1 class="text-[28px] leading-tight font-semibold tracking-tight sm:text-[32px]">CMS Dashboard</h1>
      <p class="mt-1 text-sm leading-6 text-text-tertiary">Kelola artikel, banner, dan konten tim dari satu tempat.</p>
    </header>

    <dl v-if="data && !isError" aria-label="Total konten semua penulis" class="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
      <div v-for="item in counts" :key="item.key" :class="dashboardPanel" class="flex items-center gap-2 xl:gap-4">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-600 xl:size-12">
          <component :is="item.icon" class="size-5 xl:size-6" aria-hidden="true" />
        </span>
        <div class="flex min-w-0 flex-col-reverse">
          <dt class="text-xs wrap-anywhere text-text-tertiary">{{ item.label }}</dt>
          <dd class="text-xl font-semibold wrap-anywhere tabular-nums xl:text-2xl">{{ number.format(data.totals[item.key]) }}</dd>
        </div>
      </div>
    </dl>

    <section class="rounded-xl bg-primary-50 bg-[url('/dashboard-quick-actions.png')] bg-cover bg-center bg-no-repeat p-4 sm:p-5 lg:bg-position-[right_75%]" aria-labelledby="dashboard-actions-title">
      <h2 id="dashboard-actions-title" class="flex items-center gap-2 text-lg font-semibold text-primary-700"><Zap class="size-5" aria-hidden="true" /> Aksi cepat</h2>
      <div class="mt-3 grid gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap xl:max-w-[70%]">
        <NuxtLink v-for="action in actions" :key="action.label" :to="action.to" :class="[dashboardControl, action.primary ? 'bg-primary-600 text-white hover:bg-primary-700' : 'border border-border-200 bg-bg-0 hover:text-primary-700']" class="px-3 text-xs font-semibold shadow-sm">
          <component :is="action.icon" class="size-4 shrink-0" aria-hidden="true" /> {{ action.label }}
        </NuxtLink>
      </div>
    </section>

    <CmsDashboardQueryState :pending="isPending" :fetching="isFetching" :failed="isError" @retry="refetch()">
      <div v-if="data" class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(235px,29%)]">
        <CmsDashboardArticles :items="data.recentArticles.items" preview />
        <div class="grid min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-1">
          <section :class="dashboardPanel" aria-labelledby="dashboard-categories-title">
            <header class="flex flex-wrap items-center justify-between gap-x-3">
              <h2 id="dashboard-categories-title" class="flex items-center gap-2 text-base font-semibold"><Folder class="size-5 text-primary-600" aria-hidden="true" /> Kategori</h2>
              <NuxtLink :to="dashboardTaxonomy" :class="dashboardControl" aria-label="Lihat semua kategori" class="text-xs font-semibold text-primary-700 hover:underline">Lihat semua <ArrowRight class="size-4" aria-hidden="true" /></NuxtLink>
            </header>
            <ul v-if="data.categories.items.length" class="mt-1 space-y-2" role="list">
              <li v-for="(item, index) in data.categories.items" :key="item.id" class="flex min-w-0 items-start gap-3 text-sm text-text-tertiary">
                <span :class="dots[index % dots.length]" class="mt-2 size-2 shrink-0 rounded-full" aria-hidden="true" />
                <span class="min-w-0 flex-1 wrap-anywhere">{{ item.name }}</span>
                <span class="rounded-full bg-bg-100 px-2 py-0.5 text-xs tabular-nums">{{ number.format(item.articleCount) }}<span class="sr-only"> artikel</span></span>
              </li>
            </ul>
            <p v-else class="py-2 text-sm text-text-tertiary">Belum ada kategori.</p>
          </section>

          <section :class="dashboardPanel" aria-labelledby="dashboard-tags-title">
            <header class="flex flex-wrap items-center justify-between gap-x-3">
              <h2 id="dashboard-tags-title" class="flex items-center gap-2 text-base font-semibold"><Tag class="size-5 text-primary-600" aria-hidden="true" /> Tag</h2>
              <NuxtLink :to="dashboardTags" :class="dashboardControl" aria-label="Lihat semua tag" class="text-xs font-semibold text-primary-700 hover:underline">Lihat semua <ArrowRight class="size-4" aria-hidden="true" /></NuxtLink>
            </header>
            <ul v-if="data.tags.items.length" class="mt-1 flex flex-wrap items-center gap-2" role="list">
              <li v-for="item in data.tags.items" :key="item.id" class="max-w-full rounded-full bg-primary-50 px-2.5 py-1 text-xs wrap-anywhere text-primary-700">{{ item.name }}</li>
              <li v-if="data.tags.remaining" class="rounded-full border border-primary-200 px-2.5 py-1 text-xs font-medium text-primary-700">+{{ number.format(data.tags.remaining) }} tag lainnya</li>
            </ul>
            <p v-else class="py-2 text-sm text-text-tertiary">Belum ada tag.</p>
          </section>

          <CmsDashboardChanges :items="data.recentChanges.items" :as-of="data.asOf" preview class="md:col-span-2 lg:col-span-1" />
        </div>
      </div>
    </CmsDashboardQueryState>
  </div>
</template>