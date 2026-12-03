const publicationDateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
})

export function formatArticleSchedule(value: string) {
  return `${publicationDateTime.format(new Date(value))} WIB`
}

export function toWibScheduleInput(value: string) {
  return new Date(Date.parse(value) + 7 * 60 * 60 * 1000).toISOString().slice(0, 16)
}

export function resolveScheduleChange(input: string, current: string | undefined, now = Date.now()) {
  // The picker has minute precision; an unchanged minute must preserve the original seconds.
  if (current && input === toWibScheduleInput(current)) return { valid: true, finalTime: current } as const
  const next = new Date(`${input}:00+07:00`)
  if (!input || !(next.getTime() > now)) return { valid: false } as const
  const scheduledAt = next.toISOString()
  return { valid: true, scheduledAt, finalTime: scheduledAt } as const
}