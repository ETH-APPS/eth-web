import type { ApiEnvelope } from '#shared/types/api'

export default defineNuxtRouteMiddleware(async (to) => {
  const match = to.path.match(/^\/artikel\/author\/([^/]+)(\/search)?\/?$/)
  if (!match) return
  const slug = String(to.params.authorSlug ?? match[1])
  let result: ApiEnvelope<{ slug: string }>
  try {
    result = await useRequestFetch()<ApiEnvelope<{ slug: string }>>(`/api/authors/${encodeURIComponent(slug)}`)
  }
  catch (error) {
    // Unknown authors still follow the existing page's 404 behavior.
    if (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 404) return
    throw createError({ statusCode: 502, statusMessage: 'Profil penulis belum dapat dimuat', cause: error })
  }
  if (result.data.slug !== slug) {
    return navigateTo({
      path: `/artikel/author/${encodeURIComponent(result.data.slug)}${match[2] ?? ''}`,
      query: to.query,
      hash: to.hash,
    }, { redirectCode: 301, replace: true })
  }
})
