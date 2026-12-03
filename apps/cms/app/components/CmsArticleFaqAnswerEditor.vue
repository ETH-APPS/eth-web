<script setup lang="ts">
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { faqExtensions, faqLimits, inspectFaqAnswer, isFaqHref } from '~/utils/article-faq'

const model = defineModel<string>({ required: true })
const props = defineProps<{ id: string; disabled: boolean; error?: string }>()
const answer = computed(() => inspectFaqAnswer(model.value))
const dialog = ref<HTMLDialogElement>()
const href = ref('')
const linkError = ref('')
const selection = ref<{ from: number; to: number; linked: boolean }>()
const pasted = ref(false)
const editor = useEditor({
  extensions: faqExtensions(),
  content: answer.value.editorHtml,
  editable: !props.disabled && answer.value.supported,
  editorProps: {
    attributes: { class: 'faq-prose min-h-24 px-3 py-2 outline-hidden', role: 'textbox', 'aria-multiline': 'true' },
    handleDOMEvents: {
      drop: (_view, event) => {
        if (!event.dataTransfer?.files.length && !event.dataTransfer?.getData('text/html')) return false
        event.preventDefault()
        return true
      },
      paste: (view, event) => {
        const data = event.clipboardData
        if (!data || (!data.files.length && !data.getData('text/html'))) return false
        event.preventDefault()
        pasted.value = true
        const text = data.getData('text/plain')
        if (text && view.editable) view.pasteText(text)
        return true
      },
    },
  },
  onUpdate: ({ editor }) => { model.value = editor.getHTML() },
})

watchEffect(() => {
  const instance = editor.value
  if (!instance) return
  const editable = !props.disabled && answer.value.supported
  if (instance.isEditable !== editable) instance.setEditable(editable, false)
  instance.view.dom.id = `${props.id}-editor`
  instance.view.dom.setAttribute('aria-labelledby', `${props.id}-label`)
  instance.view.dom.setAttribute('aria-invalid', String(Boolean(props.error)))
  instance.view.dom.setAttribute('aria-describedby', `${props.id}-count${props.error ? ` ${props.id}-error` : ''}`)
})
watch(() => answer.value.editorHtml, (html) => {
  const instance = editor.value
  if (instance && answer.value.supported && instance.getHTML() !== html)
    instance.commands.setContent(html, { emitUpdate: false })
}, { flush: 'post' })

const historyButtonClass = 'min-h-9 shrink-0 rounded px-2 enabled:hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500 disabled:opacity-50'

function openLink() {
  const instance = editor.value
  if (!instance) return
  const linked = instance.isActive('link')
  if (linked) instance.commands.extendMarkRange('link')
  const { from, to } = instance.state.selection
  selection.value = { from, to, linked }
  href.value = linked ? instance.getAttributes('link').href ?? '' : ''
  linkError.value = ''
  dialog.value?.showModal()
}

function closeLink() {
  dialog.value?.close()
  editor.value?.view.focus()
}

function saveLink(remove = false) {
  const instance = editor.value
  const range = selection.value
  if (!instance || !range || props.disabled) return
  if (!remove && !isFaqHref(href.value)) {
    linkError.value = 'Gunakan URL HTTP(S) atau path yang dimulai satu /, tanpa spasi.'
    return
  }
  const chain = instance.chain().setTextSelection({ from: range.from, to: range.to })
  if (remove) chain.unsetLink().run()
  else if (range.from !== range.to) chain.setLink({ href: href.value }).run()
  else {
    chain.insertContent({ type: 'text', text: href.value, marks: [{ type: 'link', attrs: { href: href.value } }] })
      .command(({ tr, state }) => {
        // Clear the mark for subsequent typing without unlinking the inserted URL.
        const link = state.schema.marks.link
        if (link) tr.removeStoredMark(link)
        return true
      })
      .run()
  }
  closeLink()
}

function recoverAnswer() {
  if (!confirm('Ganti HTML yang tidak didukung dengan teks biasa? Isi asli tidak akan dipertahankan setelah perubahan disimpan.')) return
  const inert = document.createElement('template')
  inert.innerHTML = model.value
  inert.content.querySelectorAll('script, style, template, iframe').forEach(node => node.remove())
  const paragraph = document.createElement('p')
  paragraph.textContent = inert.content.textContent
  model.value = paragraph.outerHTML
  void nextTick(() => editor.value?.commands.focus())
}
</script>

<template>
  <div class="min-w-0">
    <p :id="`${id}-label`" class="mb-2 text-[11px] font-semibold text-text-tertiary">Jawaban</p>
    <div v-show="answer.supported" class="min-w-0 rounded-lg border border-border-200 bg-bg-0 text-[12px] text-text-secondary">
      <div role="group" aria-label="Format jawaban FAQ" class="flex items-center gap-1 rounded-t-lg border-b border-border-200 bg-bg-0 px-3 py-2 text-[12px] text-text-tertiary shadow-sm sm:px-5">
        <div class="cms-toolbar-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          <CmsArticleFormatButtons :editor="editor" group="inline" :disabled="disabled" preserve-selection @link="openLink" />
          <span class="mx-1 h-5 w-px shrink-0 bg-border-200" aria-hidden="true" />
          <CmsArticleFormatButtons :editor="editor" group="list" :disabled="disabled" preserve-selection />
          <span class="mx-1 h-5 w-px shrink-0 bg-border-200" aria-hidden="true" />
          <button type="button" :disabled="disabled || !editor?.can().undo()" :class="historyButtonClass" @mousedown.prevent @click="editor?.chain().focus().undo().run()">Urungkan</button>
          <button type="button" :disabled="disabled || !editor?.can().redo()" :class="historyButtonClass" @mousedown.prevent @click="editor?.chain().focus().redo().run()">Ulangi</button>
        </div>
      </div>
      <EditorContent :editor="editor" />
    </div>
    <div v-if="!answer.supported" tabindex="-1" :aria-invalid="!!error" :aria-describedby="error ? `${id}-error` : undefined" class="rounded-lg border border-border-200 p-3 text-[12px]">
      <p>Format HTML tidak didukung. Sumber asli tetap disimpan di draft sampai Anda memperbaikinya.</p>
      <pre class="my-2 max-h-40 overflow-y-auto whitespace-pre-wrap wrap-anywhere text-text-tertiary">{{ model }}</pre>
      <button type="button" :disabled="disabled" class="min-h-11 rounded border border-border-200 px-3 text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-500" @click="recoverAnswer">Ubah ke teks biasa</button>
    </div>
    <p v-if="pasted" class="mt-1 text-[11px] text-text-tertiary" role="status">Tempelan berformat disederhanakan ke teks biasa; media tidak dimasukkan.</p>
    <p :id="`${id}-count`" class="mt-1 text-[11px] text-text-tertiary">{{ [...answer.html].length.toLocaleString('id-ID') }} / {{ faqLimits.answerHtml.toLocaleString('id-ID') }} karakter HTML input</p>
    <p v-if="error" :id="`${id}-error`" class="mt-1 text-[11px] wrap-anywhere text-error-700">{{ error }}</p>

    <dialog ref="dialog" :aria-labelledby="`${id}-link-title`" class="m-auto max-h-[90dvh] w-[min(92vw,440px)] overflow-y-auto rounded-xl border border-border-200 bg-bg-0 p-4 shadow-xl backdrop:bg-black/40 sm:p-5" @cancel.prevent="closeLink">
      <h3 :id="`${id}-link-title`" class="text-sm font-semibold text-primary-600">{{ selection?.linked ? 'Edit tautan FAQ' : 'Tambah tautan FAQ' }}</h3>
      <label :for="`${id}-href`" class="mt-3 block text-xs text-text-secondary">URL tautan</label>
      <input :id="`${id}-href`" v-model="href" autofocus type="text" inputmode="url" placeholder="https://… atau /panduan" :aria-invalid="!!linkError" :aria-describedby="linkError ? `${id}-link-error` : undefined" class="mt-2 min-h-11 w-full min-w-0 rounded border border-border-200 px-2 text-xs focus-visible:outline-2 focus-visible:outline-primary-500" @keydown.enter.prevent="saveLink()">
      <p v-if="linkError" :id="`${id}-link-error`" role="alert" class="mt-2 text-xs text-error-700">{{ linkError }}</p>
      <div class="mt-4 flex flex-wrap justify-end gap-2 text-xs">
        <button v-if="selection?.linked" type="button" :disabled="disabled" class="mr-auto min-h-11 rounded border border-border-200 px-3 text-error-700 focus-visible:outline-2" @click="saveLink(true)">Hapus tautan</button>
        <button type="button" class="min-h-11 rounded border border-border-200 px-3 focus-visible:outline-2" @click="closeLink">Batal</button>
        <button type="button" :disabled="disabled" class="min-h-11 rounded bg-primary-500 px-3 text-white focus-visible:outline-2" @click="saveLink()">Simpan tautan</button>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.cms-toolbar-scroll {
  scrollbar-width: thin;
}

:deep(.faq-prose) { overflow-wrap: anywhere; }
:deep(.faq-prose ul) { list-style: disc; padding-inline-start: 1.25rem; }
:deep(.faq-prose ol) { list-style: decimal; padding-inline-start: 1.25rem; }
:deep(.faq-prose a) { text-decoration: underline; color: var(--color-primary-600); }
</style>