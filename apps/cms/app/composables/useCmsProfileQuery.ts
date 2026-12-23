import { useQuery } from '@tanstack/vue-query'
import { getCmsUser } from '~/services/api/auth'

export function useCmsProfileQuery() {
  const { $api } = useNuxtApp()
  const { user } = useUserSession()
  const queryKey = computed(() => ['auth', 'profile', user.value?.id] as const)
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getCmsUser($api, signal),
    enabled: computed(() => !!user.value?.id),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  return { ...query, queryKey }
}
