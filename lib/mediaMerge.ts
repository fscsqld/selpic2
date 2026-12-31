/**
 * Three-way merge between this browser's media list and the server snapshot.
 * Media rows carry no per-row timestamp, so this browser records which rows it
 * changed since the last successful sync. Untouched rows follow the server.
 */

import type { MediaFile } from '@/lib/mediaStore'

export type MediaSyncState = {
  /** Ids confirmed on the server at the last pull or push. */
  known: string[]
  /** Server snapshot version this browser last saw. */
  version: string
  /** Locally added/edited ids not yet pushed → change token. */
  dirty: Record<string, string>
  /** Locally deleted ids (durable tombstones, newest last). */
  deleted: string[]
  /** Stamp written into the persisted media-store; a mismatch means a backup was imported. */
  stamp?: string
}

const STATE_KEY = 'selpic-media-sync-state'
const MAX_DELETED = 1000

/** Fields stored on the server. Others (watermark, webp stats) stay local. */
const SYNCED_FIELDS = [
  'name',
  'type',
  'url',
  'size',
  'uploadedAt',
  'category',
  'productId',
  'productName',
  'tags',
  'description',
  'order',
  'webpUrl',
  'usage',
  'mediaType',
  'thumbnailUrl',
  'fallbackImageUrl',
] as const

export function emptyMediaSyncState(): MediaSyncState {
  return { known: [], version: '', dirty: {}, deleted: [] }
}

let memoryState: MediaSyncState | null = null

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

export function readMediaSyncState(): MediaSyncState {
  if (memoryState) return memoryState
  if (typeof window === 'undefined') return emptyMediaSyncState()
  try {
    const raw = localStorage.getItem(STATE_KEY)
    if (!raw) return emptyMediaSyncState()
    const o = JSON.parse(raw) as Partial<MediaSyncState>
    return {
      known: strings(o.known),
      version: typeof o.version === 'string' ? o.version : '',
      dirty: o.dirty && typeof o.dirty === 'object' ? { ...o.dirty } : {},
      deleted: strings(o.deleted),
      ...(typeof o.stamp === 'string' && o.stamp ? { stamp: o.stamp } : {}),
    }
  } catch {
    return emptyMediaSyncState()
  }
}

export function writeMediaSyncState(state: MediaSyncState): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state))
    memoryState = null
  } catch {
    // Quota or private mode: keep tracking in memory for this tab.
    memoryState = state
  }
}

export function markMediaDirty(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return
  const state = readMediaSyncState()
  const token = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const dirty = { ...state.dirty }
  for (const id of ids) dirty[String(id)] = token
  const revived = new Set(ids.map(String))
  writeMediaSyncState({ ...state, dirty, deleted: state.deleted.filter((id) => !revived.has(id)) })
}

export function markMediaDeleted(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return
  const state = readMediaSyncState()
  const dirty = { ...state.dirty }
  const gone = ids.map(String)
  for (const id of gone) delete dirty[id]
  const deleted = [...new Set([...state.deleted, ...gone])].slice(-MAX_DELETED)
  writeMediaSyncState({ ...state, dirty, deleted })
}

export function hasPendingMediaChanges(state: MediaSyncState = readMediaSyncState()): boolean {
  if (Object.keys(state.dirty).length > 0) return true
  const known = new Set(state.known)
  return state.deleted.some((id) => known.has(id))
}

/** Server values win for synced fields, including fields cleared on the server. */
export function applyRemoteMediaFields<T extends { id?: string }>(local: T, remote: T): T {
  const next = { ...local } as Record<string, unknown>
  const r = remote as Record<string, unknown>
  for (const key of SYNCED_FIELDS) {
    if (r[key] === undefined || r[key] === null) {
      // Keep the locally assigned order when the server row never had one.
      if (key === 'order') continue
      delete next[key]
    } else {
      const mine = next[key]
      // The server truncates long strings (legacy data URLs); keep the full local value.
      if (typeof mine === 'string' && typeof r[key] === 'string' && r[key].length >= 100 &&
        mine.length > r[key].length && mine.startsWith(r[key])) continue
      next[key] = r[key]
    }
  }
  return next as T
}

export function mergeMediaSnapshots<T extends { id: string }>(opts: {
  local: T[]
  remote: T[]
  remoteVersion: string
  state: MediaSyncState
  isSuppressed?: (id: string) => boolean
}): T[] {
  const { local, remote, state } = opts
  // An unversioned empty snapshot can be a failed read; never drop local rows for it.
  const authoritative = !!opts.remoteVersion || remote.length > 0
  const known = new Set(state.known)
  const deleted = new Set(state.deleted)
  const hidden = (id: string) => deleted.has(id) || !!opts.isSuppressed?.(id)
  const remoteById = new Map(remote.filter((f) => f?.id).map((f) => [String(f.id), f]))
  const seen = new Set<string>()
  const out: T[] = []

  for (const f of local) {
    if (!f?.id) continue
    const id = String(f.id)
    if (seen.has(id) || deleted.has(id)) continue
    seen.add(id)
    const r = remoteById.get(id)
    if (r) {
      out.push(state.dirty[id] ? f : applyRemoteMediaFields(f, r))
    } else if (authoritative && known.has(id)) {
      // Was on the server and is gone now: deleted elsewhere.
      continue
    } else {
      // New local upload, or a legacy row with no sync history.
      out.push(f)
    }
  }

  for (const [id, r] of remoteById) {
    if (seen.has(id) || hidden(id)) continue
    out.push(r)
  }
  return out
}

/** State after a successful push. Edits made while the push was in flight stay dirty. */
export function mediaStateAfterPush(
  current: MediaSyncState,
  pushed: MediaSyncState,
  pushedIds: string[],
  version: string
): MediaSyncState {
  const dirty: Record<string, string> = {}
  for (const [id, token] of Object.entries(current.dirty)) {
    if (pushed.dirty[id] !== token) dirty[id] = token
  }
  return {
    known: pushedIds,
    version,
    dirty,
    deleted: current.deleted,
    ...(current.stamp ? { stamp: current.stamp } : {}),
  }
}

/** After a backup import replaced media-store, keep the restored rows instead of merging them away. */
export function mediaStateAfterRestore(state: MediaSyncState, restoredIds: string[]): MediaSyncState {
  const restored = new Set(restoredIds)
  const dirty: Record<string, string> = {}
  for (const id of restored) dirty[id] = `restore-${Date.now()}`
  return { known: [], version: '', dirty, deleted: state.deleted.filter((id) => !restored.has(id)) }
}

export function detectMediaStoreRestore(storedStamp: unknown, storedIds: string[]): void {
  const state = readMediaSyncState()
  if (!state.stamp || storedStamp === state.stamp || storedIds.length === 0) return
  writeMediaSyncState(mediaStateAfterRestore(state, storedIds))
}

/** Pending edits made in another tab live in localStorage; this tab's memory may be older. */
export function adoptPendingMediaEdits<T extends { id: string }>(
  memory: T[],
  stored: T[],
  state: MediaSyncState
): T[] {
  const pending = new Map(stored.filter((f) => f?.id && state.dirty[String(f.id)]).map((f) => [String(f.id), f]))
  if (pending.size === 0) return memory
  const out = memory.map((f) => {
    const s = pending.get(String(f.id))
    if (!s) return f
    pending.delete(String(f.id))
    return mediaSnapshotSignature([s]) === mediaSnapshotSignature([f]) ? f : ({ ...f, ...applyRemoteMediaFields(f, s) } as T)
  })
  return [...pending.values(), ...out]
}

/** Admin-browser PDP gallery: server rows win unless this browser has newer or unsent changes. */
export function mergeAdminGalleryMedia<T extends { id?: string; order?: number }>(opts: {
  local: T[]
  remote: T[]
  remoteVersion: string
  state: MediaSyncState
  /** Ids present in the local store but not linked to this product. */
  linkedElsewhere: Set<string>
}): T[] {
  const { state } = opts
  const known = new Set(state.known)
  const deleted = new Set(state.deleted)
  const remoteTime = Date.parse(opts.remoteVersion)
  const localTime = Date.parse(state.version)
  // The public endpoint is CDN cached, so it can lag behind what this browser pushed.
  const localIsCurrent = Number.isFinite(remoteTime) && Number.isFinite(localTime) && remoteTime <= localTime
  const remoteById = new Map(opts.remote.filter((f) => f?.id).map((f) => [String(f.id), f]))
  const seen = new Set<string>()
  const out: T[] = []

  for (const f of opts.local) {
    const id = String(f?.id ?? '')
    if (!id || seen.has(id) || deleted.has(id)) continue
    seen.add(id)
    const r = remoteById.get(id)
    if (state.dirty[id] || localIsCurrent) out.push(f)
    else if (r) out.push(applyRemoteMediaFields(f, r))
    else if (!known.has(id)) out.push(f)
  }
  for (const [id, r] of remoteById) {
    if (seen.has(id) || deleted.has(id) || state.dirty[id]) continue
    if (localIsCurrent && known.has(id) && opts.linkedElsewhere.has(id)) continue
    out.push(r)
  }
  return out.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
}

/** Seek position for a video thumbnail; 0 or invalid keeps the default first frame. */
export function videoThumbnailSeekTime(requested: number | undefined, duration: number): number {
  if (typeof requested !== 'number' || !Number.isFinite(requested) || requested <= 0) return 0.1
  if (Number.isFinite(duration) && duration > 0) return Math.min(requested, Math.max(0.1, duration - 0.1))
  return requested
}

export function normalizeRemoteMedia(list: unknown[]): MediaFile[] {
  return list
    .filter((m): m is MediaFile => !!m && typeof m === 'object' && !!(m as MediaFile).id)
    .map((m) => {
      const at = new Date(m.uploadedAt || 0)
      return {
        ...m,
        tags: Array.isArray(m.tags) ? m.tags : [],
        uploadedAt: Number.isNaN(at.getTime()) ? new Date(0) : at,
      }
    })
}

export function mediaSnapshotSignature(list: Array<{ id?: string }>): string {
  return JSON.stringify(
    list.map((f) => {
      const o = f as Record<string, unknown>
      return [o.id, ...SYNCED_FIELDS.map((k) => o[k] ?? null)]
    })
  )
}

/** Optional optimistic concurrency: clients that send no base version keep the old behavior. */
export function isMediaVersionConflict(baseUpdatedAt: unknown, currentUpdatedAt: string): boolean {
  if (typeof baseUpdatedAt !== 'string') return false
  return baseUpdatedAt !== (currentUpdatedAt || '')
}
