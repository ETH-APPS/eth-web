<script setup lang="ts">
import { inputClass, labelClass } from '~/constants/article-form'
import { faqLimits } from '~/utils/article-faq'
import type { useArticleFaq } from '~/composables/useArticleFaq'

const props = defineProps<{ faq: ReturnType<typeof useArticleFaq>; busy: boolean; canLoadLive?: boolean; guide?: boolean }>()
const { state: faqState, content: faqContent, errors: faqErrors, panel: faqPanel, loading: faqLoading } = props.faq
function toggleFaq(enabled: boolean) {
  faqErrors.value = {}
  props.faq.toggle(enabled)
}
function moveFaq(index: number, direction: number) {
  const items = faqContent.items
  const target = index + direction
  if (props.busy || target < 0 || target >= items.length) return
  const active = document.activeElement as HTMLElement | null
  const [item] = items.splice(index, 1)
  if (item) items.splice(target, 0, item)
  void nextTick(() => {
    if (active?.isConnected && !active.matches(':disabled')) active.focus()
    else document.getElementById(`faq-${item?.uiKey}-question`)?.focus()
  })
}
function removeFaq(index: number) {
  const item = faqContent.items[index]
  if (!item || props.busy) return
  if ((item.question.trim() || item.answerHtml.replace(/<p><\/p>/g, '').trim()) && !window.confirm('Hapus pertanyaan beserta jawabannya?')) return
  faqContent.items.splice(index, 1)
  delete faqErrors.value[`${item.uiKey}.question`]
  delete faqErrors.value[`${item.uiKey}.answerHtml`]
  void nextTick(() => document.getElementById('faq-add')?.focus())
}
function addFaq() {
  if (props.busy || faqContent.items.length >= faqLimits.items) return
  const item = props.faq.newItem()
  faqContent.items.push(item)
  void nextTick(() => document.getElementById(`faq-${item.uiKey}-question`)?.focus())
}
</script>

<template>
  <section ref="faqPanel" tabindex="-1" class="min-w-0 rounded-lg border border-border-200 bg-bg-0" aria-labelledby="faq-title">
    <header class="border-b border-border-200 px-4 py-5 sm:px-6">
      <h2 id="faq-title" class="text-[16px] font-semibold text-primary-500">{{ guide ? 'FAQ Panduan' : 'FAQ Artikel' }}</h2>
      <p class="mt-1 text-[11px] text-text-tertiary">Opsional. Tambahkan pertanyaan dan jawaban khusus {{ guide ? 'panduan' : 'artikel' }} ini.</p>
    </header>
    <fieldset :disabled="busy" class="min-w-0 space-y-4 px-4 py-4 sm:px-6">
      <div v-if="faqState === 'unknown'" class="space-y-2 text-xs text-text-secondary">
        <p>{{ faqLoading ? 'Memuat FAQ artikel asal…' : 'FAQ artikel asal belum diketahui. Simpan draft untuk mempertahankannya, atau pilih pengganti sebelum menerbitkan.' }}</p>
        <div class="flex flex-wrap gap-2">
          <button v-if="canLoadLive" type="button" :disabled="faqLoading" class="faq-button" @click="faq.loadLive">Muat FAQ asal</button>
          <button type="button" class="faq-button" @click="toggleFaq(true)">Buat FAQ pengganti</button>
          <button type="button" class="faq-button" @click="toggleFaq(false)">Tetapkan tanpa FAQ</button>
        </div>
      </div>
      <label v-else class="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-text-secondary">
        <input type="checkbox" class="size-4 accent-primary-500" :checked="faqState === 'enabled'" @change="toggleFaq(($event.target as HTMLInputElement).checked)">
        Tampilkan FAQ
      </label>
      <p v-if="faqErrors.faq" role="alert" class="text-xs wrap-anywhere text-error-700">{{ faqErrors.faq }}</p>
      <div v-if="faqState === 'enabled'" class="min-w-0 space-y-4">
        <div v-if="guide">
          <label for="guide-faq-title" :class="labelClass">Judul FAQ (maks. 80 karakter)</label>
          <input id="guide-faq-title" v-model="faqContent.title" type="text" maxlength="80" :class="[inputClass, 'min-h-11 min-w-0']" :aria-invalid="!!faqErrors.title" :aria-describedby="faqErrors.title ? 'guide-faq-title-error' : undefined">
          <p v-if="faqErrors.title" id="guide-faq-title-error" class="mt-1 text-xs wrap-anywhere text-error-700">{{ faqErrors.title }}</p>
        </div>
        <div>
          <label for="faq-subtitle" :class="labelClass">Subjudul FAQ (maks. 180 karakter)</label>
          <input id="faq-subtitle" v-model="faqContent.subtitle" type="text" :class="[inputClass, 'min-h-11 min-w-0']" :aria-invalid="!!faqErrors.subtitle" :aria-describedby="faqErrors.subtitle ? 'faq-subtitle-error' : undefined">
          <p v-if="faqErrors.subtitle" id="faq-subtitle-error" class="mt-1 text-xs wrap-anywhere text-error-700">{{ faqErrors.subtitle }}</p>
        </div>
        <div>
          <label for="faq-description" :class="labelClass">Deskripsi FAQ (opsional, maks. 1.000 karakter)</label>
          <textarea id="faq-description" v-model="faqContent.description" rows="3" :class="[inputClass, 'min-w-0 resize-y']" :aria-invalid="!!faqErrors.description" :aria-describedby="faqErrors.description ? 'faq-description-error' : undefined" />
          <p v-if="faqErrors.description" id="faq-description-error" class="mt-1 text-xs wrap-anywhere text-error-700">{{ faqErrors.description }}</p>
        </div>
        <ol class="min-w-0 space-y-3">
          <li v-for="(item, index) in faqContent.items" :key="item.uiKey" class="min-w-0 space-y-3 rounded-lg border border-border-200 p-3 sm:p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-xs font-semibold text-text-secondary">Pertanyaan {{ index + 1 }}</h3>
              <div class="flex flex-wrap gap-1">
                <button type="button" class="faq-button" :aria-label="`Naikkan pertanyaan ${index + 1}`" :disabled="index === 0" @click="moveFaq(index, -1)">Naik</button>
                <button type="button" class="faq-button" :aria-label="`Turunkan pertanyaan ${index + 1}`" :disabled="index === faqContent.items.length - 1" @click="moveFaq(index, 1)">Turun</button>
                <button type="button" class="faq-button text-error-700" :aria-label="`Hapus pertanyaan ${index + 1}`" @click="removeFaq(index)">Hapus</button>
              </div>
            </div>
            <div>
              <label :for="`faq-${item.uiKey}-question`" :class="labelClass">Pertanyaan (maks. 300 karakter)</label>
              <input :id="`faq-${item.uiKey}-question`" v-model="item.question" type="text" :class="[inputClass, 'min-h-11 min-w-0']" :aria-invalid="!!faqErrors[`${item.uiKey}.question`]" :aria-describedby="faqErrors[`${item.uiKey}.question`] ? `faq-${item.uiKey}-question-error` : undefined">
              <p v-if="faqErrors[`${item.uiKey}.question`]" :id="`faq-${item.uiKey}-question-error`" class="mt-1 text-xs wrap-anywhere text-error-700">{{ faqErrors[`${item.uiKey}.question`] }}</p>
            </div>
            <CmsArticleFaqAnswerEditor :id="`faq-${item.uiKey}-answer`" v-model="item.answerHtml" :disabled="busy" :error="faqErrors[`${item.uiKey}.answerHtml`]" />
          </li>
        </ol>
        <div tabindex="-1" :aria-invalid="!!faqErrors.items" :aria-describedby="faqErrors.items ? 'faq-items-error' : undefined" class="flex flex-wrap items-center gap-2">
            <button id="faq-add" type="button" class="faq-button text-primary-600" :disabled="faqContent.items.length >= faqLimits.items" @click="addFaq">Tambah pertanyaan</button>
          <span class="text-xs text-text-tertiary">{{ faqContent.items.length }} / {{ faqLimits.items }}</span>
        </div>
        <p v-if="faqErrors.items" id="faq-items-error" class="text-xs wrap-anywhere text-error-700">{{ faqErrors.items }}</p>
      </div>
    </fieldset>
  </section>
</template>

<style scoped>
.faq-button {
  min-height: 44px;
  min-width: 44px;
  padding-inline: 0.625rem;
  border: 1px solid var(--color-border-200);
  border-radius: 0.375rem;
  background: var(--color-bg-0);
  font-size: 0.75rem;
}
.faq-button:disabled { opacity: 0.5; }
.faq-button:focus-visible { outline: 2px solid var(--color-primary-500); }
</style>
