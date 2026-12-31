/** Guards shared by the Admin content managers. */

/** An empty CMS list is treated as missing data and restored to defaults, so the last item stays. */
export function lastCmsItemDeleteBlockMessage(itemCount: number, noun: string): string | null {
  if (itemCount > 1) return null
  return `You cannot delete the last ${noun}, because an empty list restores the default content. Deactivate it instead to hide it.`
}

/** Stable sort by the manual `order` field, matching how the storefront orders these lists. */
export function sortCmsItemsByOrder<T extends { order?: number | null }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => rank(a) - rank(b))
}

/** Hero slides break ties by id, as the homepage carousel does. */
export function sortHeroSlidesByOrder<T extends { id: string; order?: number | null }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)))
}

function rank(item: { order?: number | null }): number {
  return typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : 0
}
