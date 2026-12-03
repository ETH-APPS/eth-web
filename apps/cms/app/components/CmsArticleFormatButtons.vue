<script setup lang="ts">
import type { Editor } from '@tiptap/vue-3'
import { Link2 } from 'lucide-vue-next'

const props = defineProps<{ editor?: Editor; group: 'inline' | 'list'; disabled?: boolean; preserveSelection?: boolean }>()
const emit = defineEmits<{ link: [] }>()

const buttonClass = 'min-h-9 shrink-0 rounded hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500 disabled:opacity-50'

function onMouseDown(event: MouseEvent) {
  if (props.preserveSelection) event.preventDefault()
}
</script>

<template>
  <template v-if="group === 'inline'">
    <button type="button" aria-label="Tebal" :disabled="disabled" :aria-pressed="editor?.isActive('bold')" :class="[buttonClass, 'min-w-9 font-bold', { 'bg-bg-100 text-primary-500': editor?.isActive('bold') }]" @mousedown="onMouseDown" @click="editor?.chain().focus().toggleBold().run()">B</button>
    <button type="button" aria-label="Miring" :disabled="disabled" :aria-pressed="editor?.isActive('italic')" :class="[buttonClass, 'min-w-9 italic', { 'bg-bg-100 text-primary-500': editor?.isActive('italic') }]" @mousedown="onMouseDown" @click="editor?.chain().focus().toggleItalic().run()">I</button>
    <button type="button" :disabled="disabled" :aria-pressed="editor?.isActive('link')" :class="[buttonClass, 'flex items-center gap-1 px-2', { 'bg-bg-100 text-primary-500': editor?.isActive('link') }]" @mousedown.prevent @click="emit('link')"><Link2 :size="15" aria-hidden="true" /> Link</button>
  </template>
  <template v-else>
    <button type="button" :disabled="disabled" :aria-pressed="editor?.isActive('bulletList')" :class="[buttonClass, 'px-2', { 'bg-bg-100 text-primary-500': editor?.isActive('bulletList') }]" @mousedown="onMouseDown" @click="editor?.chain().focus().toggleBulletList().run()">Bullet</button>
    <button type="button" :disabled="disabled" :aria-pressed="editor?.isActive('orderedList')" :class="[buttonClass, 'px-2', { 'bg-bg-100 text-primary-500': editor?.isActive('orderedList') }]" @mousedown="onMouseDown" @click="editor?.chain().focus().toggleOrderedList().run()">Nomor</button>
  </template>
</template>