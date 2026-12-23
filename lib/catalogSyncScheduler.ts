import type { Product } from '@/lib/store'

let debounceTimer: ReturnType<typeof setTimeout> | null = null
/** Prevent out-of-order catalog POSTs from overwriting newer product snapshots. */
let syncChain: Promise<void> = Promise.resolve()

async function syncLatestCatalogFromStore(
  maxAttempts: number
): Promise<{ ok: boolean; status?: number }> {
  const { useStore } = await import('@/lib/store')
  const { syncCatalogToServer } = await import('@/lib/catalogSync')
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const products = useStore.getState().products
    const r = await syncCatalogToServer(products)
    if (r.ok) return r
    // A stale tab must not retry and overwrite a newer catalog snapshot.
    if (r.status === 409) return r
    await new Promise((resolve) => setTimeout(resolve, attempt * 900))
  }
  return { ok: false }
}

function enqueueCatalogSync(
  maxAttempts: number
): Promise<{ ok: boolean; status?: number }> {
  const run = syncChain.then(() => syncLatestCatalogFromStore(maxAttempts))
  syncChain = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

export async function syncCatalogToServerNow(
  maxAttempts = 3
): Promise<{ ok: boolean; status?: number }> {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  return enqueueCatalogSync(maxAttempts)
}

export function scheduleCatalogSyncToServer(_legacySnapshot?: Product[]): void {
  if (typeof window === 'undefined') return

  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void enqueueCatalogSync(3).then((r) => {
      if (!r.ok) console.warn('[catalogSyncScheduler] server sync not ok', r)
    })
  }, 500)
}
