<script setup lang="ts">
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { formatArticleSchedule } from '~/utils/article-schedule'

defineProps<{ invalid: boolean }>()
const value = defineModel<string>({ required: true })
const dialog = useTemplateRef<HTMLDialogElement>('calendar')
const selectedDate = ref('')
const hour = ref<number | ''>('')
const minute = ref<number | ''>('')
const today = ref('')
const month = ref(new Date())
const monthFormat = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'UTC' })
const weekdays = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const numberInputClass = 'min-h-11 w-full rounded-lg border border-primary-500 bg-white px-3 text-sm text-text-secondary focus-visible:outline-2 focus-visible:outline-primary-600'

const days = computed(() => {
  const year = month.value.getUTCFullYear()
  const monthIndex = month.value.getUTCMonth()
  const firstWeekday = month.value.getUTCDay()
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  return Array.from({ length: firstWeekday + count }, (_, index) => {
    const day = index - firstWeekday + 1
    if (day < 1) return null
    const date = new Date(Date.UTC(year, monthIndex, day))
    return { day, key: date.toISOString().slice(0, 10), label: dayFormat.format(date) }
  })
})

const canApply = computed(() => Boolean(selectedDate.value)
  && typeof hour.value === 'number' && Number.isInteger(hour.value) && hour.value >= 0 && hour.value <= 23
  && typeof minute.value === 'number' && Number.isInteger(minute.value) && minute.value >= 0 && minute.value <= 59)

const displayValue = computed(() => value.value ? formatArticleSchedule(`${value.value}:00+07:00`) : 'Pilih tanggal dan jam')

function open() {
  // Seed the picker from the current wall time in WIB, not the browser timezone.
  const nowWib = new Date(Date.now() + 7 * 60 * 60_000).toISOString()
  today.value = nowWib.slice(0, 10)
  const initial = value.value || nowWib
  selectedDate.value = initial.slice(0, 10)
  hour.value = Number(initial.slice(11, 13))
  minute.value = Number(initial.slice(14, 16))
  month.value = new Date(`${initial.slice(0, 7)}-01T00:00:00Z`)
  dialog.value?.showModal()
}

function moveMonth(offset: number) {
  month.value = new Date(Date.UTC(month.value.getUTCFullYear(), month.value.getUTCMonth() + offset, 1))
}

function apply() {
  if (!canApply.value) return
  value.value = `${selectedDate.value}T${String(hour.value).padStart(2, '0')}:${String(minute.value).padStart(2, '0')}`
  dialog.value?.close()
}
</script>

<template>
  <button
    id="article-schedule" type="button" aria-haspopup="dialog" aria-labelledby="article-schedule-label article-schedule-value"
    :aria-invalid="invalid" :aria-describedby="invalid ? 'article-schedule-error' : undefined"
    class="mt-2 flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-primary-500 bg-white px-3 py-2.5 text-left text-[12px] text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
    @click="open"
  >
    <span id="article-schedule-value">{{ displayValue }}</span>
    <CalendarDays :size="16" class="shrink-0 text-primary-600" aria-hidden="true" />
  </button>

  <dialog ref="calendar" aria-labelledby="publication-picker-title" class="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-[24rem] overflow-y-auto rounded-xl border border-border-200 bg-white p-4 text-text-secondary shadow-xl backdrop:bg-black/40 sm:p-5">
    <h2 id="publication-picker-title" class="text-sm font-semibold">Pilih tanggal dan jam tayang (WIB)</h2>
    <div class="mt-3 flex items-center justify-between gap-2">
      <button type="button" aria-label="Bulan sebelumnya" class="flex size-11 items-center justify-center rounded-lg text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-600" @click="moveMonth(-1)"><ChevronLeft :size="18" aria-hidden="true" /></button>
      <p aria-live="polite" class="text-center text-sm font-semibold">{{ monthFormat.format(month) }}</p>
      <button type="button" aria-label="Bulan berikutnya" class="flex size-11 items-center justify-center rounded-lg text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-600" @click="moveMonth(1)"><ChevronRight :size="18" aria-hidden="true" /></button>
    </div>
    <div class="grid grid-cols-7 text-center text-[11px]">
      <span v-for="day in weekdays" :key="day" class="pb-1 font-medium text-text-tertiary">{{ day }}</span>
      <template v-for="(day, index) in days" :key="day?.key ?? index">
        <button
          v-if="day" type="button" :aria-label="day.label" :aria-pressed="day.key === selectedDate"
          :aria-current="day.key === today ? 'date' : undefined" :disabled="day.key < today"
          class="min-h-11 rounded-md border border-transparent text-[12px] tabular-nums focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary-600 disabled:text-text-disable"
          :class="day.key === selectedDate ? 'bg-primary-600 font-semibold text-white' : 'enabled:hover:border-primary-500'"
          @click="selectedDate = day.key"
        >{{ day.day }}</button>
        <span v-else aria-hidden="true" />
      </template>
    </div>
    <div class="mt-3 grid grid-cols-2 gap-2 text-[12px]" @keydown.enter.prevent="apply">
      <label class="grid gap-1">Jam (0–23)<input v-model.number="hour" type="number" min="0" max="23" step="1" inputmode="numeric" :class="numberInputClass"></label>
      <label class="grid gap-1">Menit (0–59)<input v-model.number="minute" type="number" min="0" max="59" step="1" inputmode="numeric" :class="numberInputClass"></label>
    </div>
    <div class="mt-4 flex flex-wrap justify-end gap-2">
      <button type="button" class="min-h-11 rounded-lg border border-primary-500 px-4 text-[12px] font-semibold text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-600" @click="dialog?.close()">Batal</button>
      <button type="button" :disabled="!canApply" class="min-h-11 rounded-lg bg-primary-600 px-4 text-[12px] font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:opacity-50" @click="apply">Pilih waktu</button>
    </div>
  </dialog>
</template>