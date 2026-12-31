/**
 * True once the client store may replace server-rendered CMS.
 * Before the remote sync finishes the store holds bundled defaults or a stale cache.
 * Crawlers never sync (robots blocks the CMS API), so they keep the server copy.
 */
export function isStorefrontCmsLive(
  hydrated: boolean,
  remoteSynced: boolean,
  hasServerCms: boolean
): boolean {
  return Boolean(hydrated) && (Boolean(remoteSynced) || !hasServerCms)
}

/** Prefer server CMS on first HTML; once live, follow the client content store. */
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
