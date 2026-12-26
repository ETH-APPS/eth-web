export function articleCtaLinkError(raw: string) {
  const url = raw.trim()
  if (!url) return ''
  if (Array.from(url).length > 2048) return 'Link tujuan maksimal 2.048 karakter.'
  if (
    !/\p{Cc}/u.test(raw)
    && !/[\\\s<>"`{}|^]/u.test(url)
    && !/%(?![0-9a-f]{2})/i.test(url)
    && (/^\/(?!\/)/.test(url) || (/^https?:\/\/[^/?#]+/i.test(url) && hasHostname(url)))
  ) return ''
  return 'Gunakan URL HTTP(S) yang valid atau path yang diawali satu garis miring (/).'
}

function hasHostname(url: string) {
  try { return Boolean(new URL(url).hostname) } catch { return false }
}