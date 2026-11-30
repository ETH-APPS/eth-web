import { dehydrate, hydrate, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { DehydratedState } from '@tanstack/vue-query'

export default defineNuxtPlugin((nuxtApp) => {
  // A separate client per SSR request prevents data leaking between visitors.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 60_000, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  })
  const state = useState<DehydratedState | null>('vue-query', () => null)
  nuxtApp.vueApp.use(VueQueryPlugin, { queryClient })

  if (import.meta.server) {
    nuxtApp.hooks.hook('app:rendered', () => {
      state.value = dehydrate(queryClient)
    })
  }
  else if (state.value) {
    hydrate(queryClient, state.value)
  }
})
