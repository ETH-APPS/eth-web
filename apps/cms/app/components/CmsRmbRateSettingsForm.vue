<script setup lang="ts">
const {
  settings, isLoading, isFetching, isSaving, isReloading, marginInput, marginValue,
  fieldError, submitError, submitMessage, loadError, accessStatus, canSave,
  edit, reload, save,
} = useRmbRateSettings()
const auth = useAuth()

const rates = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dates = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long', timeStyle: 'short' })
const dayNames = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']
const statusLabels = { AVAILABLE: 'Tersedia', UNAVAILABLE: 'Belum tersedia', EXPIRED: 'Kedaluwarsa' }
const source = computed(() => settings.value?.source)
const preview = computed(() => {
  if (!source.value || marginValue.value === null) return '—'
  // API sellRate is a fixed, two-decimal string. Add in hundredths of a rupiah.
  const cents = BigInt(source.value.sellRate.replace('.', '')) + BigInt(marginValue.value) * 100n
  return `Rp${rates.format(Number(cents) / 100)}`
})
const schedule = computed(() => {
  if (!settings.value) return '—'
  const { weekdays, times } = settings.value.schedule
  const days = weekdays.join(',') === '1,2,3,4,5' ? 'Senin–Jumat' : weekdays.map(day => dayNames[day - 1]).join(', ')
  return `${days}, ${times.map(time => time.replace(':', '.')).join(', ')} WIB`
})
const buttonClass = 'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60 disabled:cursor-not-allowed'

function wib(iso: string) {
  return `${dates.format(new Date(iso))} WIB`
}

async function signInAgain() {
  try {
    await auth.logout()
  } catch {
    // Existing logout clears the local session and redirects even if revoke fails.
  }
}
</script>

<template>
  <section aria-labelledby="rmb-settings-title" class="min-w-0 max-w-5xl rounded-2xl border border-border-200 bg-bg-0 p-4 md:p-5 xl:p-6">
    <header>
      <h2 id="rmb-settings-title" class="text-base font-semibold text-text-secondary">Pengaturan Kurs RMB</h2>
      <p class="mt-1 text-[13px] leading-6 text-text-tertiary">Margin yang tersimpan langsung digunakan pada pembacaan kurs publik berikutnya jika sumber tersedia.</p>
    </header>

    <p v-if="isLoading" role="status" class="mt-4 text-sm text-text-tertiary">Memuat pengaturan kurs…</p>
    <p v-if="loadError" role="alert" class="mt-4 text-sm text-error-700">{{ loadError }}</p>

    <form v-if="settings" novalidate class="mt-5 space-y-5" @submit.prevent="save">
      <dl class="grid min-w-0 gap-4 rounded-xl border border-border-200 p-4 text-sm md:grid-cols-2 xl:grid-cols-3 [&>div]:min-w-0 [&>div]:wrap-anywhere [&_dd]:mt-1 [&_dd]:font-medium [&_dd]:text-text-secondary [&_dt]:text-xs [&_dt]:text-text-tertiary">
        <div><dt>Sumber acuan</dt><dd>BCA · CNH · TT Counter · Jual</dd></div>
        <div><dt>Kurs bank per ¥1</dt><dd>{{ source ? `Rp${rates.format(Number(source.sellRate))}` : '—' }}</dd></div>
        <div><dt>Status sumber</dt><dd>{{ statusLabels[settings.sourceStatus] }}</dd></div>
        <div><dt>Waktu sumber</dt><dd><time v-if="source" :datetime="source.sourceFetchedAt">{{ wib(source.sourceFetchedAt) }}</time><span v-else>—</span></dd></div>
        <div><dt>Margin terakhir diubah</dt><dd><time :datetime="settings.marginUpdatedAt">{{ wib(settings.marginUpdatedAt) }}</time></dd></div>
        <div><dt>Jadwal pembaruan sumber</dt><dd>{{ schedule }}</dd></div>
      </dl>

      <div class="grid min-w-0 items-start gap-4 md:grid-cols-2">
        <div class="min-w-0">
          <label for="rmb-margin" class="block text-sm font-medium text-text-secondary">Margin per ¥1 (Rp)</label>
          <input
            id="rmb-margin"
            class="mt-2 min-h-11 w-full min-w-0 scroll-mt-24 rounded-lg border bg-bg-0 px-3 text-sm text-text-secondary focus:border-primary-500 focus:outline-2 focus:outline-offset-2 focus:outline-primary-500"
            :class="fieldError ? 'border-error-600' : 'border-border-200'"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            :value="marginInput"
            :readonly="isSaving || isReloading || accessStatus === 401 || accessStatus === 403"
            :aria-invalid="!!fieldError"
            :aria-describedby="fieldError ? 'rmb-margin-help rmb-margin-error' : 'rmb-margin-help'"
            @input="edit(($event.target as HTMLInputElement).value)"
          >
          <p id="rmb-margin-help" class="mt-2 text-xs leading-5 text-text-tertiary">Tambahan dalam rupiah bulat untuk setiap yuan. Margin tersimpan: {{ settings.marginRupiah.toLocaleString('id-ID') }}.</p>
          <p v-if="fieldError" id="rmb-margin-error" role="alert" class="mt-1 text-xs leading-5 text-error-700">{{ fieldError }}</p>
        </div>
        <div class="min-w-0 rounded-xl border border-border-200 p-4">
          <h3 class="text-sm font-semibold text-text-secondary">Kurs estimasi per ¥1</h3>
          <p class="mt-1 text-xs text-text-tertiary">Preview sebelum simpan</p>
          <output for="rmb-margin" class="mt-2 block wrap-anywhere text-xl font-semibold text-text-secondary">{{ preview }}</output>
          <p v-if="settings.sourceStatus === 'EXPIRED'" class="mt-2 text-xs leading-5 text-error-700">Kurs sumber kedaluwarsa. Preview ini tidak dapat dipakai untuk estimasi publik. Margin tetap bisa disimpan.</p>
          <p v-else-if="settings.sourceStatus === 'UNAVAILABLE'" class="mt-2 text-xs leading-5 text-text-tertiary">Sumber kurs belum tersedia. Margin tetap bisa disimpan.</p>
          <p v-else class="mt-2 text-xs leading-5 text-text-tertiary">Kurs bank + margin. Bukan kurs transaksi final.</p>
        </div>
      </div>

      <p v-if="submitError" role="alert" class="wrap-anywhere text-sm leading-6 text-error-700">{{ submitError }}</p>
      <p v-if="submitMessage" role="status" class="text-sm leading-6 text-text-secondary">{{ submitMessage }}</p>
      <div class="flex flex-wrap gap-3">
        <button type="submit" :disabled="!canSave" :class="buttonClass" class="scroll-mt-24 bg-primary-500 text-white hover:bg-primary-600">{{ isSaving ? 'Menyimpan…' : 'Simpan margin' }}</button>
        <button type="button" :disabled="isSaving || isReloading" :class="buttonClass" class="scroll-mt-24 border border-border-200 text-text-secondary" @click="reload">{{ isReloading ? 'Memuat ulang…' : 'Muat ulang versi server' }}</button>
      </div>
    </form>

    <button v-else-if="loadError" type="button" :disabled="isFetching || isReloading" :class="buttonClass" class="mt-4 border border-border-200 text-text-secondary" @click="reload">{{ isReloading ? 'Memuat ulang…' : 'Muat ulang versi server' }}</button>
    <button v-if="accessStatus === 401 || accessStatus === 403" type="button" :disabled="auth.isLoggingOut.value" :class="buttonClass" class="mt-4 border border-border-200 text-text-secondary" @click="signInAgain">Masuk kembali</button>
  </section>
</template>