<script setup lang="ts">
import { generateJSON, type JSONContent } from '@tiptap/core'
import { h, type VNodeChild } from 'vue'
import { faqExtensions, inspectFaqAnswer, isFaqHref } from '~/utils/article-faq'

const props = defineProps<{ html: string }>()
const tags: Record<string, string> = { paragraph: 'p', hardBreak: 'br', bulletList: 'ul', orderedList: 'ol', listItem: 'li' }
function renderNode(node: JSONContent): VNodeChild {
  if (node.type === 'text') {
    let text: VNodeChild = node.text ?? ''
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') text = h('strong', [text])
      if (mark.type === 'italic') text = h('em', [text])
      if (mark.type === 'link' && typeof mark.attrs?.href === 'string' && isFaqHref(mark.attrs.href))
        text = h('a', { href: mark.attrs.href, target: '_blank', rel: 'noopener noreferrer', class: 'text-primary-600 underline' }, [text])
    }
    return text
  }
  const tag = tags[node.type ?? '']
  if (!tag) return null
  return h(tag, { class: tag === 'ol' ? 'list-decimal ps-5' : tag === 'ul' ? 'list-disc ps-5' : undefined }, node.content?.map(renderNode))
}
const answer = computed(() => inspectFaqAnswer(props.html))
const extensions = faqExtensions()
const SafeAnswer = () => h('div', generateJSON(answer.value.editorHtml, extensions).content?.map(renderNode))
</script>

<template>
  <SafeAnswer v-if="answer.supported" class="wrap-anywhere" />
  <p v-else class="whitespace-pre-wrap wrap-anywhere">{{ html }}</p>
</template>