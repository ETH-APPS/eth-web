export function normalizeGlossaryKeyword(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

export function glossaryLetter(keyword: string): string {
  const first = keyword
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')[0]
    ?.toUpperCase();
  return first && /^[A-Z]$/.test(first) ? first : '#';
}
