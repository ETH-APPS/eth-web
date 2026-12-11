<script setup lang="ts" generic="T extends string">
import { ChevronDown } from 'lucide-vue-next'

defineOptions({ inheritAttrs: false })

const model = defineModel<T>({ required: true })
</script>

<template>
  <div class="relative">
    <select
      v-bind="$attrs"
      v-model="model"
      class="h-12 w-full appearance-none rounded-lg border border-border-200 bg-bg-0 px-3 pr-10 text-[16px] font-normal text-text-secondary outline-none transition-[border-color,box-shadow] invalid:text-text-disable focus:border-primary-500 focus:ring-2 focus:ring-transparent forced-colors:focus:border-[Highlight]"
    >
      <slot />
    </select>

    <ChevronDown
      :size="20"
      :stroke-width="1.8"
      aria-hidden="true"
      class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary"
    />
  </div>
</template>