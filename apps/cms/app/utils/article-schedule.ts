const publicationDateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
})

export function formatArticleSchedule(value: string) {
  return `${publicationDateTime.format(new Date(value))} WIB`
}