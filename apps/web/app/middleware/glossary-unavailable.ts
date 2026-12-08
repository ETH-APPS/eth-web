export default defineNuxtRouteMiddleware(() => {
  if (useRuntimeConfig().public.glossaryEnabled === true) return

  throw createError({
    statusCode: 404,
    statusMessage: 'Glossary is not available',
  })
})
