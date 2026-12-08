import { useQuery } from '@tanstack/vue-query'
import { getGlossary } from '~/services/api/glossary'

export function useGlossaryData() {
  const { $api } = useNuxtApp()
  // Preserve the SSR error UI during hydration without serializing an Axios error.
  const initialFailure = useState('glossary-initial-failure', () => false)
  const query = useQuery({
    queryKey: ['glossary'],
    queryFn: ({ signal }) => getGlossary($api, signal),
    enabled: computed(() => !initialFailure.value),
  })

  async function retry() {
    const result = await query.refetch()
    if (result.isSuccess) initialFailure.value = false
  }

  return { ...query, initialFailure, retry }
}