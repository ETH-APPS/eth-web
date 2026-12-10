import type { ArticleDraft, DraftArticleFaq, PublishedArticle } from '#shared/types/article'
import { getArticle } from '~/services/api/articles'
import { faqLimits, inspectFaqAnswer } from '~/utils/article-faq'

export function useArticleFaq(initial?: PublishedArticle, draft?: ArticleDraft, options?: { defaultTitle: string }) {
  const { $api } = useNuxtApp()
  const original = draft ? draft.payload?.faq : initial?.faq
  const state = ref<'enabled' | 'disabled' | 'unknown'>(original ? 'enabled' : original === undefined && (draft?.articleId || initial) ? 'unknown' : 'disabled')
  const content = reactive({ title: options?.defaultTitle ?? '', subtitle: '', description: '', items: [] as { uiKey: number; question: string; answerHtml: string }[] })
  const errors = ref<Record<string, string>>({})
  const loading = ref(false)
  const panel = ref<HTMLElement>()
  let nextKey = 0
  let edited = false
  const newItem = (item?: NonNullable<DraftArticleFaq['items']>[number]) => ({ uiKey: ++nextKey, question: item?.question ?? '', answerHtml: item?.answerHtml ?? '' })
  function fill(faq: (DraftArticleFaq & { title?: string }) | null) {
    state.value = faq ? 'enabled' : 'disabled'
    content.title = faq?.title ?? options?.defaultTitle ?? ''
    content.subtitle = faq?.subtitle ?? ''
    content.description = faq?.description ?? ''
    content.items = faq?.items?.map(newItem) ?? []
  }
  if (original !== undefined) fill(original)

  async function loadLive() {
    if (!draft?.articleId || !draft.payload?.slug || state.value !== 'unknown' || loading.value) return
    loading.value = true
    try {
      const live = await getArticle($api, draft.payload.slug)
      if (!edited && live.id === draft.articleId && live.faq !== undefined) fill(live.faq)
    } catch { /* Keep omission until the origin is available or explicitly replaced. */ }
    finally { loading.value = false }
  }
  onMounted(() => { void loadLive() })

  function toggle(enabled: boolean) {
    edited = true
    state.value = enabled ? 'enabled' : 'disabled'
    if (enabled && !content.items.length) content.items.push(newItem())
  }

  function snapshot(publish = false) {
    if (state.value === 'unknown') return undefined
    if (state.value === 'disabled') return null
    const text = (value: string) => publish ? value.trim() : value
    const description = content.description.trim() ? text(content.description) : undefined
    return {
      subtitle: text(content.subtitle),
      ...(description === undefined ? {} : { description }),
      items: content.items.map(item => ({ question: text(item.question), answerHtml: inspectFaqAnswer(item.answerHtml).html })),
    }
  }

  function validate(publish: boolean) {
    const result: Record<string, string> = {}
    const check = (key: string, value: string, limit: number, required = true) => {
      if (!required && !value.trim()) return
      const length = [...(publish ? value.trim() : value)].length
      if (length > limit) result[key] = `Maksimal ${limit.toLocaleString('id-ID')} karakter.`
      else if (publish && !length) result[key] = 'Wajib diisi.'
    }
    if (publish && state.value === 'unknown') result.faq = 'Tinjau FAQ artikel asal atau pilih penggantinya sebelum menerbitkan.'
    if (state.value === 'enabled') {
      check('subtitle', content.subtitle, faqLimits.subtitle)
      check('description', content.description, faqLimits.description, false)
      if (content.items.length > faqLimits.items) result.items = 'Maksimal 20 pertanyaan.'
      else if (publish && !content.items.length) result.items = 'Tambahkan minimal satu pertanyaan.'
      for (const item of content.items) {
        check(`${item.uiKey}.question`, item.question, faqLimits.question)
        const answer = inspectFaqAnswer(item.answerHtml)
        const key = `${item.uiKey}.answerHtml`
        if ([...answer.html].length > faqLimits.answerHtml) result[key] = 'HTML input maksimal 10.000 karakter.'
        else if (publish && !answer.supported) result[key] = 'Perbaiki format atau tautan jawaban sebelum menerbitkan.'
        else if (publish && !answer.hasText) result[key] = 'Jawaban harus berisi teks.'
      }
    }
    errors.value = result
    if (Object.keys(result).length) focusError()
    return !Object.keys(result).length
  }

  function focusError() {
    void nextTick(() => (panel.value?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? panel.value)?.focus())
  }

  function applyErrors(fields: Record<string, string[]>, keys: number[]) {
    const result: Record<string, string> = {}
    for (const [path, codes] of Object.entries(fields)) {
      if (path !== 'faq' && !path.startsWith('faq.')) continue
      const item = /^faq\.items\.(\d+)\.(question|answerHtml)$/.exec(path)
      const key = item && keys[Number(item[1])] !== undefined ? `${keys[Number(item[1])]}.${item[2]}`
        : (options && path === 'faq.title') || ['faq.subtitle', 'faq.description', 'faq.items'].includes(path) ? path.slice(4) : 'faq'
      const message = codes.includes('UNSUPPORTED_HTML') ? 'Format HTML atau tautan tidak didukung.'
        : codes.includes('REQUIRED') ? 'Wajib diisi.' : `${path}: ${codes.join(', ')}`
      result[key] = result[key] ? `${result[key]} ${message}` : message
    }
    if (Object.keys(result).length) {
      errors.value = result
      focusError()
    }
  }

  return { state, content, errors, panel, loading, fill, loadLive, toggle, newItem, snapshot, validate, applyErrors }
}