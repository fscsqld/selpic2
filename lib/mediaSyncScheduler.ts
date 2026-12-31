import type { MediaFile } from '@/lib/mediaStore'

let debounceTimer: ReturnType<typeof setTimeout> | null = null
/** Serializes POSTs so an older in-flight snapshot cannot overwrite a newer full list on the server. */
let syncChain: Promise<void> = Promise.resolve()

type SyncResult = { ok: boolean; status?: number }

/** Save sync state with a fresh stamp mirrored into media-store (detects later backup imports). */
async function saveStampedState(
  merge: typeof import('@/lib/mediaMerge'),
  next: import('@/lib/mediaMerge').MediaSyncState
) {
  const { useMediaStore } = await import('@/lib/mediaStore')
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  merge.writeMediaSyncState({ ...next, stamp })
  try {
    useMediaStore.setState({})
    const stored = JSON.parse(localStorage.getItem('media-store') || '{}')
    if (stored?.state?.syncStamp === stamp) return
  } catch {
    /* fall through */
  }
  // Could not mirror the stamp; disable restore detection rather than misdetect.
  merge.writeMediaSyncState({ ...next, stamp: undefined })
}

/** Merge the fresh server snapshot into the local store, keeping this browser's pending changes. */
async function mergeFromServer() {
  const { useMediaStore } = await import('@/lib/mediaStore')
  const { fetchMediaSnapshotFromServer } = await import('@/lib/mediaSync')
  const merge = await import('@/lib/mediaMerge')
  const { getSuppressedMediaIds } = await import('@/lib/mediaDeleteTombstone')

  const remote = await fetchMediaSnapshotFromServer()
  if (!remote.ok) return { ok: false as const, status: remote.status }

  const state = merge.readMediaSyncState()
  const remoteFiles = merge.normalizeRemoteMedia(remote.mediaFiles)
  // The server returns an unversioned empty list when its read fails.
  if (!remote.updatedAt && remoteFiles.length === 0 && state.known.length > 0) {
    return { ok: false as const, status: 503 }
  }

  const { readAllMediaFromLocalStorage } = await import('@/lib/mediaGalleryLocal')
  const local = useMediaStore.getState().mediaFiles
  const suppressed = getSuppressedMediaIds()
  const files = merge.mergeMediaSnapshots({
    local: merge.adoptPendingMediaEdits(local, readAllMediaFromLocalStorage(), state),
    remote: remoteFiles,
    remoteVersion: remote.updatedAt,
    state,
    isSuppressed: (id) => suppressed.has(id),
  })
  if (merge.mediaSnapshotSignature(files) !== merge.mediaSnapshotSignature(local)) {
    useMediaStore.setState({ mediaFiles: files })
  }
  return { ok: true as const, merge, state, files, remoteFiles, remoteVersion: remote.updatedAt }
}

async function syncLatestFromStore(maxAttempts: number): Promise<SyncResult> {
  const { syncMediaToServer } = await import('@/lib/mediaSync')
  let last: SyncResult = { ok: false }
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const merged = await mergeFromServer()
    if (!merged.ok) {
      last = { ok: false, status: merged.status }
    } else {
      const r = await syncMediaToServer(merged.files, merged.remoteVersion)
      if (r.ok) {
        await saveStampedState(
          merged.merge,
          merged.merge.mediaStateAfterPush(
            merged.merge.readMediaSyncState(),
            merged.state,
            merged.files.map((f) => String(f.id)),
            r.updatedAt || ''
          )
        )
        return { ok: true, status: r.status }
      }
      last = { ok: false, status: r.status }
      // Another writer got in first: re-read and merge again.
      if (r.status === 409) continue
    }
    if (attempt < maxAttempts) await new Promise((resolve) => setTimeout(resolve, attempt * 900))
  }
  return last
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = syncChain.then(task)
  syncChain = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

/** Push current Zustand media list to the server (always reads latest state per attempt). */
export async function syncMediaToServerNow(maxAttempts = 3): Promise<SyncResult> {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  return enqueue(() => syncLatestFromStore(maxAttempts))
}

/** Pull server changes into the local store; retries changes left unsent by an earlier session. */
export async function pullMediaFromServer(): Promise<boolean> {
  const pulled = await enqueue(async () => {
    const merged = await mergeFromServer()
    if (!merged.ok) return null
    if (merged.remoteVersion || merged.remoteFiles.length > 0) {
      const current = merged.merge.readMediaSyncState()
      if (current.version !== merged.remoteVersion || !current.stamp) {
        await saveStampedState(merged.merge, {
          ...current,
          known: merged.remoteFiles.map((f) => String(f.id)),
          version: merged.remoteVersion,
        })
      }
    }
    return merged.merge.hasPendingMediaChanges()
  })
  if (pulled === null) return false
  if (pulled) scheduleMediaSyncToServer()
  return true
}

/**
 * Debounced server sync. Ignores the optional argument (legacy callers passed a snapshot that could be stale).
 * Uses a promise chain so overlapping uploads cannot reorder POSTs and drop files on the server.
 */
export function scheduleMediaSyncToServer(_legacySnapshot?: MediaFile[]): void {
  if (typeof window === 'undefined') return
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    syncChain = syncChain
      .then(async () => {
        try {
          const r = await syncLatestFromStore(3)
          if (!r.ok) console.warn('[mediaSyncScheduler] server sync not ok', r)
        } catch (e) {
          console.warn('[mediaSyncScheduler] server sync error', e)
        }
      })
      .catch(() => {
        /* never break the chain */
      })
  }, 500)
}
