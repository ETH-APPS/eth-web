<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next'
import UiContainer from '~/components/ui/Container.vue'

const props = withDefaults(defineProps<{
  title?: string
  content: {
    subtitle: string
    description: string
    items: readonly { question: string, answer?: string }[]
  }
  defaultOpenIndex?: number | null
  sectionId?: string
  compact?: boolean
}>(), {
  title: 'FAQ',
  defaultOpenIndex: 1,
  sectionId: 'faq',
})

const activeFaq = ref<number | null>(props.defaultOpenIndex)
const titleId = computed(() => `${props.sectionId}-title`)

watch(
  [() => props.content.items, () => props.defaultOpenIndex],
  () => {
    activeFaq.value = props.defaultOpenIndex
  },
)

function toggleFaq(index: number) {
  activeFaq.value = activeFaq.value === index ? null : index
}
</script>

<template>
  <section
    :id="sectionId"
    :aria-labelledby="titleId"
    class="bg-bg-0"
    :class="compact ? 'mt-8' : 'py-12 lg:py-16'"
  >
    <component :is="compact ? 'div' : UiContainer">
      <div :class="compact ? 'grid min-w-0 gap-4' : 'grid grid-cols-1 items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-8'">
        <div :class="compact ? 'min-w-0' : 'text-center lg:text-left'">
          <h2
            :id="titleId"
            class="font-bold tracking-tight text-primary-500"
            :class="compact ? 'text-[50.4px] leading-none lg:text-[108px]' : 'text-[56px] leading-none lg:text-[120px]'"
          >
            {{ title }}
          </h2>
          <p :class="compact ? 'mt-2 text-[12.6px] font-semibold text-text-tertiary lg:text-[21.6px]' : 'mt-3 text-[14px] font-semibold text-text-tertiary lg:mt-5 lg:text-[24px] lg:font-normal lg:text-text-disable'">
            {{ content.subtitle }}
          </p>
          <p :class="compact ? 'mt-2 text-[14.4px] leading-[1.55] text-text-secondary' : 'mt-5 text-[16px] font-medium leading-[1.45] text-text-secondary lg:mt-8 lg:font-normal lg:leading-[1.55]'">
            {{ content.description }}
          </p>
        </div>

        <div :class="compact ? 'min-w-0 space-y-2' : 'mx-auto w-full max-w-[720px] space-y-2 lg:max-w-none'">
          <article
            v-for="(faq, index) in content.items"
            :key="`${sectionId}-${index}`"
            class="rounded-md border transition-[border-color,box-shadow] duration-300 lg:rounded-2xl"
            :class="activeFaq === index
              ? 'border-border-200 shadow-[0_5px_12px_rgba(15,23,42,0.10)]'
              : 'border-transparent hover:border-border-200 hover:shadow-[0_2px_6px_rgba(15,23,42,0.06)]'"
          >
            <h3>
              <button
                type="button"
                class="flex w-full items-start gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:rounded-2xl"
                :class="compact ? 'min-h-11 px-3 py-3' : 'min-h-12 px-4 py-3 lg:items-center lg:gap-3 lg:px-5 lg:py-4'"
                :aria-expanded="activeFaq === index"
                :aria-controls="`${sectionId}-answer-${index}`"
                @click="toggleFaq(index)"
              >
                <span
                  aria-hidden="true"
                  class="flex shrink-0 items-center justify-center rounded-full bg-[#4fb3a5] font-medium text-bg-0"
                  :class="compact ? 'mt-0.5 size-[14.4px] text-[9px] lg:mt-0 lg:size-[21.6px] lg:text-[10.8px]' : 'mt-1 size-4 text-[10px] lg:mt-0 lg:size-6 lg:text-[12px]'"
                >
                  Q
                </span>
                <span
                  class="min-w-0 flex-1 leading-[1.5] transition-colors duration-200"
                  :class="[
                    compact ? 'text-[14.4px]' : 'text-[16px] lg:leading-normal',
                    activeFaq === index ? 'font-semibold text-primary-500 lg:font-medium' : 'font-normal text-text-secondary',
                  ]"
                >
                  {{ faq.question }}
                </span>
                <ChevronDown
                  :size="compact ? 18 : 20"
                  :stroke-width="1.8"
                  aria-hidden="true"
                  class="mt-0.5 shrink-0 text-text-disable transition-transform duration-300 lg:mt-0"
                  :class="activeFaq === index ? 'rotate-180' : ''"
                />
              </button>
            </h3>

            <div
              :id="`${sectionId}-answer-${index}`"
              :aria-hidden="activeFaq !== index"
              :inert="activeFaq !== index"
              class="grid transition-[grid-template-rows] duration-300 ease-out"
              :class="activeFaq === index ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'"
            >
              <div class="overflow-hidden">
                <div class="flex gap-2 border-t border-border-200" :class="compact ? 'mx-3 py-3' : 'mx-4 pb-5 pt-4 lg:mx-5 lg:gap-3'">
                  <span
                    aria-hidden="true"
                    class="flex shrink-0 items-center justify-center rounded-full bg-primary-300 font-medium text-bg-0"
                    :class="compact ? 'mt-0.5 size-[14.4px] text-[9px] lg:mt-0 lg:size-[21.6px] lg:text-[10.8px]' : 'mt-1 size-4 text-[10px] lg:mt-0 lg:size-6 lg:text-[12px]'"
                  >
                    A
                  </span>
                  <slot name="answer" :index="index">
                    <p class="min-w-0 font-normal leading-[1.55] text-text-secondary" :class="compact ? 'text-[14.4px]' : 'text-[16px]'">
                      {{ faq.answer }}
                    </p>
                  </slot>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </component>
  </section>

  <slot />
</template>
