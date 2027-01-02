<script setup lang="ts">
import { ArrowRight, FileText, Folder, History, Image, Tag } from 'lucide-vue-next'
import type { DashboardChange } from '#shared/types/dashboard'
import { dashboardControl, dashboardDate, dashboardPanel } from '~/utils/dashboard'

defineProps<{ items: DashboardChange[], preview?: boolean, asOf?: string }>()

const resources = {
  ARTICLE: { label: 'Artikel', icon: FileText },
  DRAFT: { label: 'Draft', icon: FileText },
  BANNER: { label: 'Banner', icon: Image },
  CATEGORY: { label: 'Kategori', icon: Folder },
  TAG: { label: 'Tag', icon: Tag },
}
const actions = { CREATED: 'dibuat', UPDATED: 'diperbarui', PUBLISHED: 'diterbitkan', SAVED: 'disimpan' }
const relative = new Intl.RelativeTimeFormat('id-ID')

function relativeTime(value: string, asOf?: string) {
  const minutes = Math.max(0, Math.floor(((asOf ? Date.parse(asOf) : Date.now()) - Date.parse(value)) / 60_000))
  if (minutes < 1) return 'Baru saja'
  if (minutes < 60) return relative.format(-minutes, 'minute')
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour')
  return relative.format(-Math.floor(minutes / 1440), 'day')
}
</script>

<template>
  <section :class="dashboardPanel" aria-labelledby="dashboard-changes-title">
    <header class="flex flex-wrap items-center justify-between gap-x-3">
      <h2 id="dashboard-changes-title" class="flex items-center gap-2 text-base font-semibold">
        <History class="size-5 shrink-0 text-primary-600" aria-hidden="true" /> Perubahan terbaru
      </h2>
      <NuxtLink v-if="preview" to="/dashboard/changes" :class="dashboardControl" aria-label="Lihat semua perubahan" class="text-xs font-semibold text-primary-700 hover:underline">
        Lihat semua <ArrowRight class="size-4" aria-hidden="true" />
      </NuxtLink>
    </header>
    <p class="mt-1 mb-3 text-xs leading-5 text-text-tertiary">Kondisi terbaru konten yang masih ada, bukan riwayat audit.</p>
    <p v-if="!items.length" class="py-2 text-sm text-text-tertiary">Tidak ada perubahan di halaman ini.</p>
    <ol v-else class="ml-2 space-y-3 border-l border-border-200 pl-4" role="list">
      <li v-for="item in items" :key="item.id" class="relative flex gap-2 before:absolute before:top-1.5 before:-left-5 before:size-2 before:rounded-full before:bg-primary-500">
        <component :is="resources[item.resourceType].icon" class="mt-0.5 size-4 shrink-0 text-primary-600" aria-hidden="true" />
        <div class="min-w-0">
          <p class="text-xs leading-5 font-medium wrap-anywhere">{{ resources[item.resourceType].label }} “{{ item.title?.trim() || 'Tanpa judul' }}” {{ actions[item.changeType] }}</p>
          <time :datetime="item.occurredAt" :title="`${dashboardDate.format(new Date(item.occurredAt))} WIB`" class="text-xs text-text-tertiary">{{ relativeTime(item.occurredAt, asOf) }}</time>
        </div>
      </li>
    </ol>
  </section>
</template>