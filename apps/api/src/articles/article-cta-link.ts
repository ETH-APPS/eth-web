export function isArticleCtaLink(url: string) {
  if (/[\\\s\p{Cc}<>"`{}|^]/u.test(url) || /%(?![0-9a-f]{2})/i.test(url))
    return false;
  if (/^\/(?!\/)/.test(url)) return true;
  // Reject forms WHATWG URL repairs (e.g. a third slash), and require a host.
  if (!/^https?:\/\/[^/?#]+/i.test(url)) return false;
  return Boolean(URL.parse(url)?.hostname);
}

export function trimArticleCtaLink(value: unknown) {
  return typeof value === 'string' &&
    (!value.trim() || !/[\p{Cc}]/u.test(value))
    ? value.trim()
    : value;
}
