export const dashboardControl = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500'
export const dashboardPanel = 'min-w-0 rounded-xl border border-border-200 bg-bg-0 p-4 shadow-sm sm:p-5'
export const dashboardTaxonomy = '/articles/categories'
export const dashboardTags = `${dashboardTaxonomy}#tag-artikel`

export const dashboardDate = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
})