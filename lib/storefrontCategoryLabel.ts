/** Customer-facing category names. Catalog values such as HotGoods stay unchanged. */
export function storefrontCategoryLabel(category: string | null | undefined): string {
  const raw = String(category || '').trim()
  if (!raw) return ''
  const key = raw.replace(/\s+/g, '').toLowerCase()
  if (key === 'hotgoods' || key === 'markets') return 'Market S'
  if (key === 'phonecases') return 'Phone Cases'
  return raw
}
