<script setup lang="ts">
import { Extension } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'
import { Table, TableKit, TableView } from '@tiptap/extension-table'
import StarterKit from '@tiptap/starter-kit'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Maximize2, Minimize2 } from 'lucide-vue-next'
import type { ArticleBodyImageDraft } from '~/types/article'

const props = defineProps<{
  modelValue: string
  images: ArticleBodyImageDraft[]
  guide?: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:images': [value: ArticleBodyImageDraft[]]
}>()

const BodyImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      'data-local-image-id': {
        default: null,
        parseHTML: element => element.getAttribute('data-local-image-id'),
        renderHTML: attributes => attributes['data-local-image-id']
          ? { 'data-local-image-id': attributes['data-local-image-id'] }
          : {},
      },
      'data-media-id': {
        default: null,
        parseHTML: element => element.getAttribute('data-media-id'),
        renderHTML: attributes => attributes['data-media-id']
          ? { 'data-media-id': attributes['data-media-id'] }
          : {},
      },
    }
  },
})

const TextAlignment = Extension.create({
  name: 'articleTextAlignment',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        textAlign: {
          default: null,
          parseHTML: element => ['left', 'center', 'right', 'justify'].includes(element.style.textAlign) ? element.style.textAlign : null,
          renderHTML: attributes => attributes.textAlign ? { style: `text-align: ${attributes.textAlign}` } : {},
        },
      },
    }]
  },
})

const GuideAttributes = Extension.create({
  name: 'guideAttributes',
  addGlobalAttributes() {
    return [
      { types: ['heading'], attributes: { id: { default: null }, 'data-toc-label': { default: null } } },
      { types: ['tableHeader'], attributes: { scope: { default: null } } },
    ]
  },
})

function serializeGuide(html: string) {
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  for (const table of body.querySelectorAll('table')) {
    const header = table.tBodies[0]?.rows[0]
    if (header?.cells.length && Array.from(header.cells).every(cell => cell.tagName === 'TH' && cell.scope !== 'row')) {
      table.createTHead().append(header)
      for (const cell of header.cells) if (!cell.scope) cell.scope = 'col'
    }
    for (const cell of table.querySelectorAll('th, td')) {
      if (cell.childNodes.length === 1 && cell.firstElementChild?.matches('p:not([style])'))
        cell.replaceChildren(...cell.firstElementChild.childNodes)
    }
  }
  return body.innerHTML
}

const textAlignments = [
  { value: 'left', label: 'Rata kiri', icon: AlignLeft },
  { value: 'center', label: 'Rata tengah', icon: AlignCenter },
  { value: 'right', label: 'Rata kanan', icon: AlignRight },
  { value: 'justify', label: 'Rata kiri kanan', icon: AlignJustify },
] as const

const BodyTable = Table.extend({
  renderHTML() {
    return ['table', {}, ['tbody', 0]]
  },
  addNodeView() {
    const editor = this.editor
    return ({ node, view, getPos, HTMLAttributes }) => {
      const tableView = new TableView(node, this.options.cellMinWidth, view, HTMLAttributes)
      tableView.dom.classList.add('cms-table-wrapper')
      const tableLine = document.createElement('div')
      tableLine.className = 'cms-table-line'
      tableView.dom.appendChild(tableLine)
      tableLine.appendChild(tableView.table)

      function addAtTableEnd(axis: 'row' | 'column') {
        const tablePos = getPos()
        if (typeof tablePos !== 'number') return
        const table = editor.state.doc.nodeAt(tablePos)
        if (!table?.childCount) return

        const rowIndex = axis === 'row' ? table.childCount - 1 : 0
        let rowPos = tablePos + 1
        for (let index = 0; index < rowIndex; index++) rowPos += table.child(index).nodeSize
        const row = table.child(rowIndex)
        if (!row.childCount) return

        const cellIndex = axis === 'column' ? row.childCount - 1 : 0
        let cellPos = rowPos + 1
        for (let index = 0; index < cellIndex; index++) cellPos += row.child(index).nodeSize
        const command = editor.chain().focus().setTextSelection(cellPos + 2)
        if (axis === 'row') command.addRowAfter().run()
        else command.addColumnAfter().run()
      }

      for (const axis of ['column', 'row'] as const) {
        const button = document.createElement('button')
        button.type = 'button'
        button.contentEditable = 'false'
        button.className = `cms-table-control cms-table-add-${axis}`
        button.textContent = '+'
        button.setAttribute('aria-label', axis === 'row' ? 'Tambah baris di bawah tabel' : 'Tambah kolom di kanan tabel')
        button.title = axis === 'row' ? 'Tambah baris di bawah tabel' : 'Tambah kolom di kanan tabel'
        button.addEventListener('mousedown', event => event.preventDefault())
        button.addEventListener('click', () => addAtTableEnd(axis))
        if (axis === 'row') tableView.dom.appendChild(button)
        else tableLine.appendChild(button)
      }

      const deleteToolbar = document.createElement('div')
      deleteToolbar.className = 'cms-table-delete-toolbar'
      deleteToolbar.contentEditable = 'false'
      deleteToolbar.setAttribute('role', 'toolbar')
      deleteToolbar.setAttribute('aria-label', 'Hapus dari tabel')
      const deleteFeedback = document.createElement('span')
      deleteFeedback.className = 'cms-table-delete-feedback'
      deleteFeedback.setAttribute('aria-live', 'polite')
      deleteFeedback.textContent = 'Klik sel tabel dulu.'
      deleteFeedback.hidden = true

      for (const action of ['row', 'column', 'table'] as const) {
        const button = document.createElement('button')
        button.type = 'button'
        button.contentEditable = 'false'
        button.className = `cms-table-delete-${action}`
        button.textContent = action === 'row' ? '− Baris' : action === 'column' ? '− Kolom' : 'Hapus tabel'
        button.title = action === 'row' ? 'Hapus baris pada sel yang dipilih' : action === 'column' ? 'Hapus kolom pada sel yang dipilih' : 'Hapus seluruh tabel'
        button.addEventListener('mousedown', event => event.preventDefault())
        button.addEventListener('click', () => {
          const tablePos = getPos()
          if (typeof tablePos !== 'number') return
          const table = editor.state.doc.nodeAt(tablePos)
          if (!table) return
          const { from, to } = editor.state.selection
          const selectionInTable = from > tablePos && to < tablePos + table.nodeSize
          if (!selectionInTable && action !== 'table') {
            deleteFeedback.hidden = false
            return
          }
          const command = editor.chain().focus()
          if (!selectionInTable) command.setTextSelection(tablePos + 4)
          if (action === 'row') command.deleteRow().run()
          else if (action === 'column') command.deleteColumn().run()
          else command.deleteTable().run()
          deleteFeedback.hidden = true
        })
        deleteToolbar.appendChild(button)
      }
      deleteToolbar.appendChild(deleteFeedback)
      tableView.dom.appendChild(deleteToolbar)

      return Object.assign(tableView, {
        stopEvent: (event: Event) => event.target instanceof Element && Boolean(event.target.closest('.cms-table-control, .cms-table-delete-toolbar')),
      })
    }
  },
})

const imageInput = ref<HTMLInputElement | null>(null)
const imageDialog = ref<HTMLDialogElement | null>(null)
const pendingImageFile = ref<File | null>(null)
const pendingImageUrl = ref('')
const imageAlt = ref('')
const imageError = ref('')
const drafts = shallowRef<ArticleBodyImageDraft[]>([...props.images])
const editorRoot = ref<HTMLElement | null>(null)
const isFullscreen = ref(false)
const fullscreenError = ref('')
const linkDialog = ref<HTMLDialogElement | null>(null)
const linkUrl = ref('')
const linkText = ref('')
const linkNofollow = ref(false)
const linkNoreferrer = ref(true)
const linkNoopener = ref(true)
const linkSponsored = ref(false)
const linkError = ref('')
const linkSelection = ref<{ from: number, to: number, editing: boolean } | null>(null)

function syncImages(html: string) {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  const usedIds = new Set(
    [...body.querySelectorAll('img[data-local-image-id]')]
      .map(image => image.getAttribute('data-local-image-id'))
      .filter((id): id is string => Boolean(id)),
  )
  const removed = drafts.value.filter(image => !usedIds.has(image.id))
  removed.forEach(image => URL.revokeObjectURL(image.previewUrl))
  if (removed.length) {
    drafts.value = drafts.value.filter(image => usedIds.has(image.id))
    emit('update:images', drafts.value)
  }
}

const editor = useEditor({
  content: props.modelValue,
  extensions: [
    StarterKit.configure({
      blockquote: false,
      code: false,
      codeBlock: false,
      heading: { levels: [2, 3] },
      horizontalRule: false,
      link: {
        openOnClick: false,
        autolink: false,
        linkOnPaste: false,
        HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
      },
      strike: false,
      underline: false,
    }),
    TableKit.configure({ table: false }),
    BodyTable,
    ...(props.guide ? [GuideAttributes] : [BodyImage.configure({ allowBase64: false })]),
    TextAlignment,
    Placeholder.configure({ placeholder: props.guide ? 'Mulai tulis panduan di sini...' : 'Mulai tulis artikel di sini...' }),
  ],
  editorProps: {
    attributes: {
      'aria-label': props.guide ? 'Isi panduan' : 'Isi artikel',
      'aria-multiline': 'true',
      'role': 'textbox',
    },
    handlePaste: (_view, event) => Boolean(event.clipboardData?.files.length),
    handleDrop: (_view, event) => Boolean(event.dataTransfer?.files.length),
    transformPastedHTML(html) {
      const body = new DOMParser().parseFromString(html, 'text/html').body
      body.querySelectorAll('img').forEach(image => image.remove())
      return body.innerHTML
    },
  },
  onUpdate: ({ editor }) => {
    const html = props.guide ? serializeGuide(editor.getHTML()) : editor.getHTML()
    emit('update:modelValue', html)
    syncImages(html)
  },
})

function editGuideAnchor() {
  const instance = editor.value
  if (!instance?.isActive('heading')) return
  const attrs = instance.getAttributes('heading')
  const id = window.prompt('ID anchor (contoh: persiapan-impor). Mengubahnya dapat memutus tautan lama.', attrs.id ?? '')
  if (id === null) return
  const label = window.prompt('Label di daftar isi. Kosongkan untuk memakai teks heading.', attrs['data-toc-label'] ?? '')
  if (label === null) return
  instance.chain().focus().updateAttributes('heading', { id: id.trim() || null, 'data-toc-label': label.trim() || null }).run()
}

function syncFullscreen() {
  isFullscreen.value = document.fullscreenElement === editorRoot.value
}

async function toggleFullscreen() {
  if (!editorRoot.value) return
  fullscreenError.value = ''
  try {
    if (document.fullscreenElement === editorRoot.value)
      await document.exitFullscreen()
    else {
      await editorRoot.value.requestFullscreen()
      editor.value?.commands.focus()
    }
  } catch {
    fullscreenError.value = 'Layar penuh tidak tersedia di browser ini.'
  }
}

// Parent dengan overflow hidden/auto yang tidak benar-benar scroll akan memutus position: sticky.
// Ubah sementara jadi overflow: clip (tetap memotong konten, tapi bukan scroll container).
const stickyFixes: { el: HTMLElement, overflow: string }[] = []

function releaseStickyBlockers() {
  let el = editorRoot.value?.parentElement ?? null
  while (el && el !== document.body) {
    const style = getComputedStyle(el)
    const clips = [style.overflowX, style.overflowY].some(value => ['hidden', 'auto', 'scroll'].includes(value))
    const reallyScrolls = ['auto', 'scroll'].includes(style.overflowY) && el.scrollHeight > el.clientHeight + 1
    if (clips && !reallyScrolls) {
      stickyFixes.push({ el, overflow: el.style.overflow })
      el.style.overflow = 'clip'
    }
    el = el.parentElement
  }
}

function restoreStickyBlockers() {
  stickyFixes.forEach(({ el, overflow }) => { el.style.overflow = overflow })
  stickyFixes.length = 0
}

onMounted(() => {
  document.addEventListener('fullscreenchange', syncFullscreen)
  requestAnimationFrame(releaseStickyBlockers)
})

function setTextAlignment(value: 'left' | 'center' | 'right' | 'justify') {
  if (!editor.value) return
  const { from, to } = editor.value.state.selection
  const transaction = editor.value.state.tr
  editor.value.state.doc.nodesBetween(from, to, (node, position) => {
    if (['paragraph', 'heading'].includes(node.type.name) && node.attrs.textAlign !== value)
      transaction.setNodeMarkup(position, undefined, { ...node.attrs, textAlign: value })
  })
  if (transaction.docChanged) editor.value.view.dispatch(transaction)
  editor.value.commands.focus()
}

function linkHref(value: string) {
  const trimmed = value.trim()
  if (!trimmed || /\s/.test(trimmed) || trimmed.startsWith('//')) return null
  const href = /^[a-z][a-z\d+.-]*:/i.test(trimmed) || trimmed.startsWith('/')
    ? trimmed
    : `https://${trimmed}`
  if (href.startsWith('/')) return href
  try {
    const url = new URL(href)
    return ['http:', 'https:'].includes(url.protocol) && url.hostname ? href : null
  } catch {
    return null
  }
}

function openLinkDialog() {
  if (!editor.value) return
  const { from, to } = editor.value.state.selection
  const editing = editor.value.isActive('link')
  linkSelection.value = { from, to, editing }
  linkText.value = from === to ? '' : editor.value.state.doc.textBetween(from, to, ' ')
  const attrs = editing ? editor.value.getAttributes('link') : {}
  linkUrl.value = String(attrs.href || '')
  const tokens = typeof attrs.rel === 'string' ? attrs.rel.toLowerCase().split(/[\t\n\f\r ]+/) : []
  linkNofollow.value = tokens.includes('nofollow')
  linkNoreferrer.value = !editing || tokens.includes('noreferrer')
  linkNoopener.value = !editing || tokens.includes('noopener')
  linkSponsored.value = tokens.includes('sponsored')
  linkError.value = ''
  linkDialog.value?.showModal()
}

function closeLinkDialog() {
  linkDialog.value?.close()
  linkSelection.value = null
  linkError.value = ''
}

function saveLink() {
  if (!editor.value || !linkSelection.value) return
  const href = linkHref(linkUrl.value)
  if (!href) {
    linkError.value = 'Masukkan URL http atau https, atau path yang diawali /.'
    return
  }
  const { from, to, editing } = linkSelection.value
  if (from === to && !editing && !linkText.value.trim()) {
    linkError.value = 'Teks tautan wajib diisi.'
    return
  }
  const chain = editor.value.chain().focus().setTextSelection({ from, to })
  const attrs = {
    href,
    rel: [
      ...(props.guide || linkNoopener.value ? ['noopener'] : []),
      ...(props.guide || linkNoreferrer.value ? ['noreferrer'] : []),
      ...(linkNofollow.value ? ['nofollow'] : []),
      ...(!props.guide && linkSponsored.value ? ['sponsored'] : []),
    ].join(' '),
  }
  if (from !== to) chain.setLink(attrs).run()
  else if (editing) chain.extendMarkRange('link').setLink(attrs).run()
  else chain.insertContent({ type: 'text', text: linkText.value.trim(), marks: [{ type: 'link', attrs }] }).run()
  closeLinkDialog()
}

function removeLink() {
  if (!editor.value || !linkSelection.value) return
  const { from, to } = linkSelection.value
  const chain = editor.value.chain().focus().setTextSelection({ from, to })
  if (from === to) chain.extendMarkRange('link')
  chain.unsetLink().run()
  closeLinkDialog()
}

function openImagePicker() {
  imageError.value = ''
  imageInput.value?.click()
}

function selectImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    imageError.value = 'Gunakan JPG, PNG, atau WebP maksimal 5 MB.'
    return
  }

  if (pendingImageUrl.value)
    URL.revokeObjectURL(pendingImageUrl.value)
  pendingImageFile.value = file
  pendingImageUrl.value = URL.createObjectURL(file)
  imageAlt.value = ''
  imageError.value = ''
  imageDialog.value?.showModal()
}

function resetPendingImage() {
  if (pendingImageUrl.value)
    URL.revokeObjectURL(pendingImageUrl.value)
  pendingImageFile.value = null
  pendingImageUrl.value = ''
  imageAlt.value = ''
}

function cancelImage() {
  imageDialog.value?.close()
  resetPendingImage()
}

function insertImage() {
  const alt = imageAlt.value.trim()
  if (!alt) {
    imageError.value = 'Teks alternatif gambar wajib diisi.'
    return
  }
  if (!editor.value || !pendingImageFile.value || !pendingImageUrl.value) return

  const image: ArticleBodyImageDraft = {
    id: crypto.randomUUID(),
    file: pendingImageFile.value,
    previewUrl: pendingImageUrl.value,
    alt,
  }
  drafts.value = [...drafts.value, image]
  emit('update:images', drafts.value)
  editor.value.chain().focus().insertContent({
    type: 'image',
    attrs: {
      src: image.previewUrl,
      alt: image.alt,
      'data-local-image-id': image.id,
    },
  }).run()

  pendingImageFile.value = null
  pendingImageUrl.value = ''
  imageAlt.value = ''
  imageError.value = ''
  imageDialog.value?.close()
}

watch(() => props.modelValue, (value) => {
  const instance = editor.value
  if (!instance) return
  const html = instance.getHTML()
  if ((props.guide ? serializeGuide(html) : html) !== value)
    instance.commands.setContent(value, { emitUpdate: false })
})

watch(() => props.images, (value) => {
  drafts.value = [...value]
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreen)
  restoreStickyBlockers()
  resetPendingImage()
  drafts.value.forEach(image => URL.revokeObjectURL(image.previewUrl))
})
</script>

<template>
  <div ref="editorRoot" class="cms-article-editor">
    <!-- Toolbar sticky: tombol format bisa scroll horizontal, tombol layar penuh tetap di kanan -->
    <div
      role="toolbar"
      aria-label="Format isi artikel"
      class="sticky top-16 z-20 flex items-center gap-1 border-b border-border-200 bg-bg-0 px-3 py-2 text-[12px] text-text-tertiary shadow-sm sm:px-5"
    >
      <div class="cms-toolbar-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        <button type="button" :class="{ 'bg-bg-100 text-primary-500': editor?.isActive('paragraph') }" class="min-h-9 shrink-0 rounded px-2 hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="editor?.chain().focus().setParagraph().run()">Paragraf</button>
        <button type="button" :class="{ 'bg-bg-100 text-primary-500': editor?.isActive('heading', { level: 2 }) }" class="min-h-9 shrink-0 rounded px-2 font-semibold hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="editor?.chain().focus().toggleHeading({ level: 2 }).run()">H2</button>
        <button type="button" :class="{ 'bg-bg-100 text-primary-500': editor?.isActive('heading', { level: 3 }) }" class="min-h-9 shrink-0 rounded px-2 font-semibold hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="editor?.chain().focus().toggleHeading({ level: 3 }).run()">H3</button>
        <span class="mx-1 h-5 w-px shrink-0 bg-border-200" aria-hidden="true" />
        <CmsArticleFormatButtons :editor="editor" group="inline" @link="openLinkDialog" />
        <span class="mx-1 h-5 w-px shrink-0 bg-border-200" aria-hidden="true" />
        <button v-for="alignment in textAlignments" :key="alignment.value" type="button" :aria-label="alignment.label" :title="alignment.label" :aria-pressed="editor?.isActive({ textAlign: alignment.value })" :class="{ 'bg-bg-100 text-primary-500': editor?.isActive({ textAlign: alignment.value }) }" class="flex size-9 shrink-0 items-center justify-center rounded hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="setTextAlignment(alignment.value)"><component :is="alignment.icon" :size="16" aria-hidden="true" /></button>
        <span class="mx-1 h-5 w-px shrink-0 bg-border-200" aria-hidden="true" />
        <CmsArticleFormatButtons :editor="editor" group="list" />
        <button type="button" title="Sisipkan tabel 3 × 3" class="min-h-9 shrink-0 rounded px-2 hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()">Tabel</button>
        <button type="button" class="min-h-9 shrink-0 rounded px-2 hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="editor?.chain().focus().setHardBreak().run()">Baris baru</button>
        <button v-if="guide" type="button" :disabled="!editor?.isActive('heading')" class="min-h-9 shrink-0 rounded px-2 hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500 disabled:opacity-50" @click="editGuideAnchor">Anchor H2/H3</button>
        <button v-else type="button" class="min-h-9 shrink-0 rounded px-2 hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="openImagePicker">Gambar</button>
      </div>
      <button type="button" :aria-label="isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'" :aria-pressed="isFullscreen" :title="isFullscreen ? 'Keluar layar penuh (Esc)' : 'Layar penuh'" class="flex size-9 shrink-0 items-center justify-center rounded text-primary-500 hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="toggleFullscreen">
        <Minimize2 v-if="isFullscreen" :size="16" aria-hidden="true" />
        <Maximize2 v-else :size="16" aria-hidden="true" />
      </button>
      <input v-if="!guide" ref="imageInput" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" @change="selectImage">
    </div>
    <p v-if="fullscreenError" role="alert" class="border-b border-border-200 px-5 py-2 text-[11px] text-error-600">{{ fullscreenError }}</p>
    <p v-if="imageError" role="alert" class="border-b border-border-200 px-5 py-2 text-[11px] text-error-600">{{ imageError }}</p>
    <EditorContent :editor="editor" class="article-editor min-h-[300px] px-5 py-5 text-[13px] leading-[1.75] text-text-secondary lg:min-h-[410px]" />

    <dialog
      v-if="!guide"
      ref="imageDialog"
      aria-labelledby="body-image-title"
      class="m-auto w-[min(92vw,460px)] rounded-xl border border-border-200 bg-bg-0 p-0 shadow-xl backdrop:bg-black/40"
      @cancel.prevent="cancelImage"
    >
      <form method="dialog" class="p-5" @submit.prevent="insertImage">
        <h3 id="body-image-title" class="text-base font-semibold text-primary-500">Tambahkan gambar</h3>
        <img v-if="pendingImageUrl" :src="pendingImageUrl" alt="Pratinjau gambar yang akan ditambahkan" class="mt-4 max-h-56 w-full rounded-lg bg-bg-100 object-contain">
        <p class="mt-2 truncate text-[11px] text-text-disable">{{ pendingImageFile?.name }}</p>
        <label for="body-image-alt" class="mt-4 block text-[11px] font-semibold text-text-tertiary">Teks alternatif <span class="text-primary-500">*</span></label>
        <input
          id="body-image-alt"
          v-model="imageAlt"
          type="text"
          maxlength="300"
          autofocus
          placeholder="Jelaskan isi gambar"
          class="mt-2 w-full rounded-lg border border-border-200 bg-bg-0 px-3 py-2.5 text-[12px] text-text-secondary outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
          :aria-invalid="!!imageError"
        >
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="min-h-10 rounded-lg border border-border-200 px-4 text-[12px] text-text-secondary" @click="cancelImage">Batal</button>
          <button type="submit" class="min-h-10 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white">Tambahkan</button>
        </div>
      </form>
    </dialog>

    <dialog ref="linkDialog" aria-labelledby="body-link-title" class="m-auto w-[min(92vw,440px)] rounded-xl border border-border-200 bg-bg-0 p-0 shadow-xl backdrop:bg-black/40" @cancel.prevent="closeLinkDialog">
      <form class="p-5" @submit.prevent="saveLink">
        <h3 id="body-link-title" class="text-base font-semibold text-primary-500">{{ linkSelection?.editing ? 'Ubah tautan' : 'Sisipkan tautan' }}</h3>
        <p v-if="linkSelection && linkSelection.from !== linkSelection.to" class="mt-2 text-[11px] text-text-disable">Tautan akan dipasang pada teks yang dipilih.</p>
        <div v-if="linkSelection && linkSelection.from === linkSelection.to && !linkSelection.editing" class="mt-4">
          <label for="body-link-text" class="block text-[11px] font-semibold text-text-tertiary">Teks tautan</label>
          <input id="body-link-text" v-model="linkText" type="text" maxlength="300" placeholder="Teks yang tampil di artikel" class="mt-2 w-full rounded-lg border border-border-200 bg-bg-0 px-3 py-2.5 text-[12px] text-text-secondary outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100">
        </div>
        <label for="body-link-url" class="mt-4 block text-[11px] font-semibold text-text-tertiary">Alamat URL</label>
        <input id="body-link-url" v-model="linkUrl" type="text" inputmode="url" placeholder="https://contoh.com" class="mt-2 w-full rounded-lg border border-border-200 bg-bg-0 px-3 py-2.5 text-[12px] text-text-secondary outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100" :aria-invalid="!!linkError" :aria-describedby="linkError ? 'body-link-help body-link-error' : 'body-link-help'">
        <p id="body-link-help" class="mt-1 text-[10px] text-text-disable">Gunakan alamat website atau path internal yang diawali /.</p>
        <p v-if="linkError" id="body-link-error" class="mt-1 text-[11px] text-error-600">{{ linkError }}</p>
        <label for="body-link-nofollow" class="mt-2 flex min-h-11 cursor-pointer items-center gap-2 py-1 text-[12px] text-text-secondary">
          <input id="body-link-nofollow" v-model="linkNofollow" type="checkbox" aria-describedby="body-link-nofollow-help" class="size-4 shrink-0 accent-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
          <span class="font-semibold">Nofollow</span>
        </label>
        <p id="body-link-nofollow-help" class="text-[10px] text-text-disable">Tambahkan rel="nofollow" pada tautan ini.</p>
        <template v-if="!props.guide">
          <label for="body-link-noreferrer" class="mt-2 flex min-h-11 cursor-pointer items-center gap-2 py-1 text-[12px] text-text-secondary">
            <input id="body-link-noreferrer" v-model="linkNoreferrer" type="checkbox" aria-describedby="body-link-noreferrer-help" class="size-4 shrink-0 accent-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
            <span class="font-semibold">Noreferrer</span>
          </label>
          <p id="body-link-noreferrer-help" class="text-[10px] text-text-disable">Tambahkan rel="noreferrer" pada tautan ini.</p>
          <label for="body-link-noopener" class="mt-2 flex min-h-11 cursor-pointer items-center gap-2 py-1 text-[12px] text-text-secondary">
            <input id="body-link-noopener" v-model="linkNoopener" type="checkbox" aria-describedby="body-link-noopener-help" class="size-4 shrink-0 accent-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
            <span class="font-semibold">Noopener</span>
          </label>
          <p id="body-link-noopener-help" class="text-[10px] text-text-disable">Tambahkan rel="noopener" pada tautan ini.</p>
          <label for="body-link-sponsored" class="mt-2 flex min-h-11 cursor-pointer items-center gap-2 py-1 text-[12px] text-text-secondary">
            <input id="body-link-sponsored" v-model="linkSponsored" type="checkbox" aria-describedby="body-link-sponsored-help" class="size-4 shrink-0 accent-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
            <span class="font-semibold">Sponsored</span>
          </label>
          <p id="body-link-sponsored-help" class="text-[10px] text-text-disable">Tambahkan rel="sponsored" untuk tautan iklan atau penempatan berbayar.</p>
        </template>
        <div class="mt-5 flex flex-wrap justify-end gap-2">
          <button v-if="linkSelection?.editing" type="button" class="mr-auto min-h-10 rounded-lg border border-error-600 px-3 text-[12px] text-error-700" @click="removeLink">Hapus tautan</button>
          <button type="button" class="min-h-10 rounded-lg border border-border-200 px-4 text-[12px] text-text-secondary" @click="closeLinkDialog">Batal</button>
          <button type="submit" class="min-h-10 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white">Simpan</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.cms-toolbar-scroll {
  scrollbar-width: thin;
}

.cms-article-editor:fullscreen {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  padding: 1rem;
  overflow: hidden;
  background: var(--color-bg-0);
}

.cms-article-editor:fullscreen > [role="toolbar"] {
  position: static;
  flex: none;
  border: 1px solid var(--color-border-200);
  border-radius: 0.5rem 0.5rem 0 0;
  box-shadow: none;
}

.cms-article-editor:fullscreen > .article-editor {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  border: 1px solid var(--color-border-200);
  border-top: 0;
  border-radius: 0 0 0.5rem 0.5rem;
}

.cms-article-editor:fullscreen > .article-editor :deep(.ProseMirror) {
  min-height: 100%;
}

.article-editor :deep(.ProseMirror) {
  min-height: inherit;
  overflow-x: auto;
  outline: none;
}

.article-editor :deep(a) {
  color: var(--color-primary-500);
  text-decoration: underline;
}

.article-editor :deep(p.is-editor-empty:first-child::before) {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  color: var(--color-text-disable);
  pointer-events: none;
}

.article-editor :deep(h2) {
  margin: 1rem 0 0.5rem;
  font-size: 1.25rem;
  font-weight: 600;
}

.article-editor :deep(h3) {
  margin: 0.9rem 0 0.4rem;
  font-size: 1rem;
  font-weight: 600;
}

.article-editor :deep(p) {
  margin: 0.45rem 0;
}

.article-editor :deep(ul) {
  list-style: disc;
  padding-left: 1.5rem;
}

.article-editor :deep(ol) {
  list-style: decimal;
  padding-left: 1.5rem;
}

.article-editor :deep(table) {
  width: max-content;
  border-collapse: collapse;
}

.article-editor :deep(.cms-table-wrapper) {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: max-content;
  margin: 1rem 0;
}

.article-editor :deep(.cms-table-line) {
  display: flex;
  align-items: stretch;
  gap: 4px;
}

.article-editor :deep(.cms-table-control) {
  border: 1px dashed var(--color-border-200);
  border-radius: 0.25rem;
  background: var(--color-bg-100);
  color: var(--color-text-secondary);
  font-size: 18px;
  cursor: pointer;
}

.article-editor :deep(.cms-table-control:hover),
.article-editor :deep(.cms-table-control:focus-visible),
.article-editor :deep(.cms-table-delete-toolbar button:hover),
.article-editor :deep(.cms-table-delete-toolbar button:focus-visible) {
  border-color: var(--color-primary-500);
  color: var(--color-primary-500);
}

.article-editor :deep(.cms-table-control:focus-visible),
.article-editor :deep(.cms-table-delete-toolbar button:focus-visible) {
  outline: 2px solid var(--color-primary-500);
  outline-offset: 2px;
}

.article-editor :deep(.cms-table-add-column) {
  flex: none;
  width: 28px;
}

.article-editor :deep(.cms-table-add-row) {
  width: calc(100% - 32px);
  height: 28px;
  margin-top: 4px;
}

.article-editor :deep(.cms-table-delete-toolbar) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
  width: calc(100% - 32px);
  contain: inline-size;
  margin-top: 0.25rem;
  font-size: 11px;
}

.article-editor :deep(.cms-table-delete-feedback) {
  width: 100%;
  color: var(--color-text-tertiary);
}

.article-editor :deep(.cms-table-delete-feedback[hidden]) {
  display: none;
}

.article-editor :deep(.cms-table-delete-toolbar button) {
  min-height: 28px;
  padding: 0 0.375rem;
  border: 1px solid transparent;
  border-radius: 0.25rem;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 11px;
  cursor: pointer;
}

.article-editor :deep(.cms-table-delete-toolbar .cms-table-delete-table) {
  color: var(--color-error-700);
}

.article-editor :deep(th),
.article-editor :deep(td) {
  min-width: 4.5rem;
  border: 1px solid var(--color-border-200);
  padding: 0.5rem;
  text-align: left;
  vertical-align: top;
}

.article-editor :deep(th) {
  background: var(--color-bg-100);
  font-weight: 600;
}

@media (min-width: 640px) {
  .article-editor :deep(th),
  .article-editor :deep(td) {
    min-width: 6rem;
  }
}

.article-editor :deep(img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1rem 0;
  border-radius: 0.5rem;
}
</style>
