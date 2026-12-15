<script setup lang="ts">
import axios from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { CargoRateConfig, CargoRateMode, CargoService, UpdateCargoRate } from '#shared/types/cargo-rates'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Tarif Kargo | ETH Cargo CMS' })

interface DraftOption { id: string, label: string, price: string }
interface Draft { mode: CargoRateMode, fixedPrice: string, options: DraftOption[], version: number }
const services: { id: CargoService, label: string, unit: string }[] = [
  { id: 'FCL', label: 'FCL Cargo', unit: 'm³' },
  { id: 'LCL', label: 'LCL Cargo', unit: 'm³' },
  { id: 'AIR', label: 'Air Cargo', unit: 'kg' },
]
const { $api } = useNuxtApp()
const drafts = reactive({} as Record<CargoService, Draft>)
const errors = reactive({} as Record<CargoService, string>)
const messages = reactive({} as Record<CargoService, string>)
const saving = ref<CargoService | null>(null)
const loading = ref(true)
const loadError = ref('')

function adopt(rate: CargoRateConfig) {
  drafts[rate.service] = {
    mode: rate.mode,
    fixedPrice: rate.fixedPrice == null ? '' : String(rate.fixedPrice),
    options: rate.options.map(option => ({ ...option, price: String(option.price) })),
    version: rate.version,
  }
  errors[rate.service] = ''
  messages[rate.service] = ''
}

async function load(service?: CargoService) {
  if (!service) loading.value = true
  loadError.value = ''
  try {
    const { data: envelope } = await $api.get<ApiEnvelope<CargoRateConfig[]>>('/cms/cargo-rates')
    for (const rate of envelope.data) if (!service || rate.service === service) adopt(rate)
  } catch {
    loadError.value = 'Pengaturan tarif gagal dimuat. Periksa koneksi dan sesi CMS, lalu coba lagi.'
  } finally {
    if (!service) loading.value = false
  }
}

function price(value: string) {
  return /^[1-9]\d*$/.test(value.trim()) && Number(value) <= 2_147_483_647 ? Number(value) : null
}

function addOption(service: CargoService) {
  drafts[service].options.push({ id: crypto.randomUUID(), label: '', price: '' })
}

async function save(service: CargoService) {
  const draft = drafts[service]
  if (!draft || saving.value) return
  errors[service] = ''
  messages[service] = ''
  const options = draft.mode === 'DROPDOWN'
    ? draft.options.map(option => ({ id: option.id, label: option.label.trim(), price: price(option.price) }))
    : []
  if (draft.mode === 'FIXED' && price(draft.fixedPrice) === null) {
    errors[service] = 'Masukkan harga tetap dalam rupiah bulat, minimal 1 dan maksimal 2.147.483.647.'
    return
  }
  if (draft.mode === 'DROPDOWN' && (!options.length || options.length > 20 || options.some(option => !option.label || option.label.length > 80 || option.price === null)
    || new Set(options.map(option => option.label.toLocaleLowerCase('id-ID'))).size !== options.length)) {
    errors[service] = 'Isi 1–20 pilihan dengan nama unik dan harga rupiah bulat yang valid.'
    return
  }
  const payload: UpdateCargoRate = {
    mode: draft.mode,
    fixedPrice: draft.mode === 'FIXED' ? price(draft.fixedPrice) : null,
    options: options.map(option => ({ ...option, price: option.price! })),
    expectedVersion: draft.version,
  }
  saving.value = service
  try {
    const { data: envelope } = await $api.put<ApiEnvelope<CargoRateConfig>>(`/cms/cargo-rates/${service}`, payload)
    adopt(envelope.data)
    messages[service] = 'Tarif tersimpan. Form publik akan memakai pengaturan ini pada pemuatan berikutnya.'
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    errors[service] = status === 409
      ? 'Pengaturan ini telah diubah di tempat lain. Muat ulang versi server sebelum menyimpan.'
      : status === 401 || status === 403
        ? 'Sesi atau izin CMS tidak berlaku. Masuk kembali untuk mengubah tarif.'
        : 'Tarif belum dapat dikonfirmasi tersimpan. Muat ulang versi server sebelum mencoba lagi.'
  } finally {
    saving.value = null
  }
}

onMounted(() => load())
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header>
      <p class="text-[11px] font-semibold tracking-[0.16em] text-primary-500">WORKSPACE</p>
      <h1 class="mt-2 text-[28px] font-semibold leading-tight text-text-secondary sm:text-[32px]">Tarif Kargo</h1>
      <p class="mt-2 text-[13px] leading-6 text-text-tertiary">Tentukan cara pengunjung memilih harga pengiriman pada kalkulator kargo.</p>
    </header>

    <p v-if="loading" role="status">Memuat pengaturan tarif…</p>
    <p v-if="loadError" role="alert" class="text-error-700">{{ loadError }}</p>
    <button v-if="loadError" type="button" class="min-h-11 rounded-lg border border-border-200 px-4" @click="load()">Coba lagi</button>

    <div class="grid gap-5 xl:grid-cols-3">
      <section v-for="service in services" :key="service.id" class="min-w-0 rounded-2xl border border-border-200 bg-white p-4 sm:p-5">
        <h2 class="text-lg font-semibold text-text-secondary">{{ service.label }}</h2>
        <p class="mt-1 text-sm text-text-tertiary">Tarif per {{ service.unit }}</p>
        <form v-if="drafts[service.id]" class="mt-5 space-y-5" @submit.prevent="save(service.id)">
          <label class="block text-sm font-medium text-text-secondary">
            Bentuk harga pengiriman
            <select v-model="drafts[service.id].mode" class="mt-2 min-h-11 w-full rounded-lg border border-border-200 bg-white px-3 focus:outline-2 focus:outline-primary-500">
              <option value="MANUAL">Pengunjung mengisi harga</option>
              <option value="FIXED">Satu harga tetap</option>
              <option value="DROPDOWN">Pilihan harga</option>
            </select>
          </label>

          <label v-if="drafts[service.id].mode === 'FIXED'" class="block text-sm font-medium text-text-secondary">
            Harga tetap (Rp/{{ service.unit }})
            <input v-model="drafts[service.id].fixedPrice" type="text" inputmode="numeric" autocomplete="off" class="mt-2 min-h-11 w-full rounded-lg border border-border-200 px-3 focus:outline-2 focus:outline-primary-500" placeholder="Contoh: 500000" required>
          </label>

          <div v-if="drafts[service.id].mode === 'DROPDOWN'" class="space-y-4">
            <p class="text-sm text-text-tertiary">Pengunjung memilih satu opsi. Harga tiap opsi tidak dapat diubah di form publik.</p>
            <div v-for="(option, index) in drafts[service.id].options" :key="option.id" class="rounded-xl border border-border-200 p-3">
              <label class="block text-sm text-text-secondary">Nama pilihan
                <input v-model="option.label" type="text" maxlength="80" class="mt-1 min-h-11 w-full rounded-lg border border-border-200 px-3" :placeholder="`Contoh: ${index === 0 ? 'Baterai' : 'Kain'}`" required>
              </label>
              <label class="mt-3 block text-sm text-text-secondary">Harga (Rp/{{ service.unit }})
                <input v-model="option.price" type="text" inputmode="numeric" autocomplete="off" class="mt-1 min-h-11 w-full rounded-lg border border-border-200 px-3" placeholder="Contoh: 500000" required>
              </label>
              <button type="button" class="mt-3 min-h-11 text-sm font-medium text-error-700" @click="drafts[service.id].options.splice(index, 1)">Hapus pilihan</button>
            </div>
            <button type="button" :disabled="drafts[service.id].options.length >= 20" class="min-h-11 rounded-lg border border-border-200 px-4 text-sm disabled:opacity-50" @click="addOption(service.id)">Tambah pilihan</button>
          </div>

          <p v-if="errors[service.id]" role="alert" class="text-sm text-error-700">{{ errors[service.id] }}</p>
          <p v-if="messages[service.id]" role="status" class="text-sm text-text-secondary">{{ messages[service.id] }}</p>
          <div class="flex flex-wrap gap-3">
            <button type="submit" :disabled="saving !== null" class="min-h-11 rounded-lg bg-primary-500 px-4 text-sm font-semibold text-white disabled:opacity-50">{{ saving === service.id ? 'Menyimpan…' : 'Simpan tarif' }}</button>
            <button type="button" :disabled="saving !== null" class="min-h-11 rounded-lg border border-border-200 px-4 text-sm text-text-secondary disabled:opacity-50" @click="load(service.id)">Buang isian &amp; muat ulang</button>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>
