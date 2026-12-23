/** Prefer server CMS on first HTML; after hydrate, follow the live content store. */
export function pickStorefrontSectionContent<T>(
  hydrated: boolean,
  storeItems: T[] | null | undefined,
  initialItems: T[] | null | undefined
): T[] {
  const store = Array.isArray(storeItems) ? storeItems : []
  const initial = Array.isArray(initialItems) ? initialItems : []
  if (!hydrated) return initial.length > 0 ? initial : store
  return store.length > 0 ? store : initial
}
