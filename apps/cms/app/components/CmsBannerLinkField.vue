<script setup lang="ts">
import type { BannerForm } from '~/composables/useBannerForm'

const props = defineProps<{ form: BannerForm }>()
const { linkUrl, errors } = props.form
const id = `${useId()}-banner-link`
</script>

<template>
  <div class="min-w-0 space-y-1 text-[12px] text-text-secondary">
    <label :for="id" class="block font-medium">Link tujuan (opsional)</label>
    <!-- A text input silently strips newlines from pasted URLs. Preserve them for validation. -->
    <textarea
      :id="id"
      v-model="linkUrl"
      rows="1"
      inputmode="url"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      placeholder="/layanan atau https://wa.me/6281234567890"
      :aria-invalid="!!errors.linkUrl"
      :aria-describedby="errors.linkUrl ? `${id}-error` : undefined"
      class="block min-h-11 w-full resize-none rounded-lg border border-border-200 px-3 py-2.5 text-[13px] whitespace-pre outline-none placeholder:text-text-disable focus:border-primary-500"
    />
    <p v-if="errors.linkUrl" :id="`${id}-error`" role="alert" class="text-error-600">{{ errors.linkUrl }}</p>
  </div>
</template>