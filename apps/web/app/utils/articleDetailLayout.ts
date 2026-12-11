import type { ComputedRef, InjectionKey, ShallowRef } from 'vue'

export interface ArticleDetailLayoutState {
  slug: string
  hasArticle: ComputedRef<boolean>
}

export const articleDetailLayoutKey: InjectionKey<ShallowRef<ArticleDetailLayoutState | undefined>> = Symbol('article-detail-layout')