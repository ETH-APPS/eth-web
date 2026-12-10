export default defineEventHandler(event => {
  if (useRuntimeConfig(event).public.glossaryEnabled !== true) {
    throw createError({ statusCode: 404 })
  }

  return sendRedirect(event, '/sitemap-page.xml', 301)
})