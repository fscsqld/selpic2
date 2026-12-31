'use client'

/**
 * CMS reads: same-origin `/api/site-config/public` (service role) with a direct Supabase fallback.
 * CMS writes: same-origin `/api/admin/site-config` (admin session + service role). Do not upsert
 * `site_configs` from the browser — RLS blocks anon and legacy local admin has no JWT.
 */
import { createSupabaseBrowserClientNoStore } from '@/lib/supabase/browser'
import { STOREFRONT_CMS_CONFIG_KEY } from '@/lib/siteConfigConstants'
import { scheduleLogAdminActivityThrottled } from '@/lib/loadLogAdminActivity'
import { unwrapSiteConfigValue } from '@/lib/siteConfigWritePayload'
import { isTransientSiteConfigNetworkError, isBrowserLikelyOffline } from '@/lib/siteConfigNetworkError'
import {
  SITE_CONFIG_CONFLICT_MESSAGE,
  SITE_CONFIG_NOT_LOADED_MESSAGE,
  isStaleSiteConfigVersion,
  nextSiteConfigVersion,
  shouldBypassSiteConfigCache,
} from '@/lib/siteConfigVersion'

export { isTransientSiteConfigNetworkError } from '@/lib/siteConfigNetworkError'

function siteConfigSupabase() {
  return createSupabaseBrowserClientNoStore()
}

/**
 * Browser CMS reads must stay same-origin (relative URL).
 * Cousin: NEXT_PUBLIC_BASE_URL pinned to an old LAN IP (e.g. 192.168.1.104)
 * while the PC is on another address → net::ERR_CONNECTION_TIMED_OUT on
 * /api/site-config/public even though localhost works.
 */
function resolvePublicSiteConfigUrl(): string {
  if (typeof window !== 'undefined') {
    return '/api/site-config/public'
  }
  const base = (process.env.NEXT_PUBLIC_BASE_URL || '').trim().replace(/\/$/, '')
  if (base) {
    return `${base}/api/site-config/public`
  }
  return '/api/site-config/public'
}

/** Legacy: Zustand가 localStorage에 쓴 문자열을 그대로 upsert할 때 사용 */
let saveTimer: ReturnType<typeof setTimeout> | undefined
let pendingSerialized: string | undefined

/** 스토어 partialize 객체를 직접 upsert할 때 사용 (권장 경로) */
let stateTimer: ReturnType<typeof setTimeout> | undefined
let pendingState: Record<string, unknown> | undefined

let flushHandlersInstalled = false

/** False after logout / outside authenticated admin — skip schedule/flush so 401 is not shown on login. */
let cloudWritesAllowed = false

/** Version of the cloud snapshot this tab's store is based on. */
let baseVersion: string | null = null
let remoteLoaded = false
/** Versions sent without a confirmed response; the server may have stored them. */
let unconfirmedVersions: string[] = []
let writesInFlight = 0
let writeGeneration = 0
let writeChain: Promise<void> = Promise.resolve()
let conflictPending = false
let applyingRemote = false
let appliedRemotePayload: Record<string, unknown> | null = null

const LAST_WRITE_KEY = 'selpic-cms-last-write-at'
export const SITE_CONFIG_CONFLICT_EVENT = 'site-config-conflict'

function readLastWriteAt(): number | null {
  try {
    const raw = Number(window.localStorage.getItem(LAST_WRITE_KEY))
    return raw > 0 ? raw : null
  } catch {
    return null
  }
}

function rememberWrite() {
  try {
    window.localStorage.setItem(LAST_WRITE_KEY, String(Date.now()))
  } catch {
    // ignore
  }
}

export function hasPendingSiteConfigWrite(): boolean {
  return Boolean(pendingState || pendingSerialized) || writesInFlight > 0
}

export function getSiteConfigWriteGeneration(): number {
  return writeGeneration
}

export function getSiteConfigBaseVersion(): string | null {
  return baseVersion
}

export function hasLoadedRemoteSiteConfig(): boolean {
  return remoteLoaded
}

export function isApplyingRemoteSiteConfig(): boolean {
  return applyingRemote
}

export function getAppliedRemoteSiteConfigPayload(): Record<string, unknown> | null {
  return appliedRemotePayload
}

/** Run a remote merge without triggering autosave, and adopt its version as the base. */
export function applyRemoteSiteConfig(
  version: string | null,
  apply: () => Record<string, unknown>
): void {
  applyingRemote = true
  try {
    appliedRemotePayload = apply()
  } finally {
    applyingRemote = false
  }
  baseVersion = version
  remoteLoaded = true
  unconfirmedVersions = []
  conflictPending = false
}

const DEBOUNCE_MS = 400
const UPSERT_NETWORK_RETRY_MS = 700

type SiteConfigWriteStatus =
  | { kind: 'idle' }
  | { kind: 'saving'; source: 'state' | 'string' }
  | { kind: 'saved'; source: 'state' | 'string'; at: number }
  | { kind: 'error'; source: 'state' | 'string'; at: number; message: string }

let lastStatus: SiteConfigWriteStatus = { kind: 'idle' }

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function emitStatus(next: SiteConfigWriteStatus) {
  lastStatus = next
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(new CustomEvent('site-config-write-status', { detail: next }))
  } catch {
    // ignore
  }
}

export function getLastSiteConfigWriteStatus(): SiteConfigWriteStatus {
  return lastStatus
}

/** Drop debounced payloads without calling the API (logout / leave admin). */
export function cancelPendingSiteConfigWrites(): void {
  clearTimeout(saveTimer)
  saveTimer = undefined
  pendingSerialized = undefined
  clearTimeout(stateTimer)
  stateTimer = undefined
  pendingState = undefined
}

export function resetSiteConfigWriteStatus(): void {
  emitStatus({ kind: 'idle' })
}

/**
 * Gate for CMS cloud upserts. Call with false on admin logout before signOut so
 * template remount / pagehide flushes do not POST with a dead session.
 */
export function setSiteConfigCloudWritesAllowed(allowed: boolean): void {
  cloudWritesAllowed = allowed
  if (!allowed) {
    cancelPendingSiteConfigWrites()
    resetSiteConfigWriteStatus()
  }
}

export function areSiteConfigCloudWritesAllowed(): boolean {
  return cloudWritesAllowed
}

/**
 * Persists the Zustand persist payload (JSON string of `{ state, version }`) to Supabase.
 * Prefer `scheduleSiteConfigStateUpsert` / `SiteConfigStoreAutosave`; kept for manual/legacy callers.
 */
export function scheduleSiteConfigPersistString(serialized: string): void {
  if (!cloudWritesAllowed) return
  pendingSerialized = serialized
  installFlushHandlersOnce()
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const payload = pendingSerialized
    pendingSerialized = undefined
    if (!payload || !cloudWritesAllowed) return
    void pushPersistStringToSupabase(payload).catch(() => {})
  }, DEBOUNCE_MS)
}

/**
 * partialize된 CMS state 객체를 Supabase에 저장 (스토어 subscribe 경로).
 * localStorage 디바운스/누락과 무관하게 동일 페이로드를 보냅니다.
 */
export function scheduleSiteConfigStateUpsert(state: Record<string, unknown>): void {
  if (!cloudWritesAllowed) return
  writeGeneration += 1
  pendingState = state
  installFlushHandlersOnce()
  clearTimeout(stateTimer)
  stateTimer = setTimeout(() => {
    const s = pendingState
    pendingState = undefined
    if (!s || !cloudWritesAllowed) return
    void upsertSiteConfigValue(s).catch(() => {})
  }, DEBOUNCE_MS)
}

/** 디바운스 없이 즉시 Supabase에 반영 (백업 가져오기 등) */
export function persistSiteConfigPayloadNow(serialized: string): Promise<void> {
  if (!cloudWritesAllowed) return Promise.resolve()
  pendingSerialized = undefined
  clearTimeout(saveTimer)
  saveTimer = undefined
  // Backup import is an explicit overwrite.
  clearTimeout(stateTimer)
  stateTimer = undefined
  pendingState = undefined
  return pushPersistStringToSupabase(serialized, true)
}

export function persistSiteConfigStateNow(state: Record<string, unknown>): Promise<void> {
  if (!cloudWritesAllowed) return Promise.resolve()
  pendingState = undefined
  clearTimeout(stateTimer)
  stateTimer = undefined
  return upsertSiteConfigValue(state)
}

/**
 * 페이지 이탈/백그라운드 전환 시 디바운스 저장이 유실되지 않도록 즉시 플러시합니다.
 */
export function flushPendingSiteConfigPersist(): void {
  if (!cloudWritesAllowed) {
    cancelPendingSiteConfigWrites()
    return
  }
  clearTimeout(saveTimer)
  saveTimer = undefined
  const payload = pendingSerialized
  pendingSerialized = undefined
  if (!payload) return
  void pushPersistStringToSupabase(payload).catch(() => {})
}

export function flushPendingSiteConfigState(): void {
  if (!cloudWritesAllowed) {
    cancelPendingSiteConfigWrites()
    return
  }
  clearTimeout(stateTimer)
  stateTimer = undefined
  const s = pendingState
  pendingState = undefined
  if (!s) return
  void upsertSiteConfigValue(s).catch(() => {})
}

function flushAllPendingSiteConfigWrites(): void {
  flushPendingSiteConfigPersist()
  flushPendingSiteConfigState()
}

function installFlushHandlersOnce(): void {
  if (flushHandlersInstalled) return
  if (typeof window === 'undefined') return
  flushHandlersInstalled = true

  window.addEventListener('pagehide', () => flushAllPendingSiteConfigWrites())
  window.addEventListener('beforeunload', () => flushAllPendingSiteConfigWrites())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAllPendingSiteConfigWrites()
  })
}

/** Writes run one at a time so each one builds on the version the previous one produced. */
function upsertSiteConfigValue(state: Record<string, unknown>, force = false): Promise<void> {
  if (!cloudWritesAllowed) return Promise.resolve()
  writesInFlight += 1
  writeGeneration += 1
  const run = writeChain.then(() => performSiteConfigUpsert(state, force))
  const settled = run.finally(() => {
    writesInFlight -= 1
    writeGeneration += 1
  })
  writeChain = settled.catch(() => {})
  return settled
}

function failSiteConfigWrite(message: string): never {
  emitStatus({ kind: 'error', source: 'state', at: Date.now(), message })
  throw new Error(message)
}

async function performSiteConfigUpsert(state: Record<string, unknown>, force: boolean): Promise<void> {
  if (!cloudWritesAllowed) return
  const remoteSyncDisabled = (process.env.NEXT_PUBLIC_DISABLE_REMOTE_CMS_SYNC || '').trim() === '1'
  if (!force) {
    if (conflictPending) failSiteConfigWrite(SITE_CONFIG_CONFLICT_MESSAGE)
    if (!remoteLoaded && !remoteSyncDisabled) failSiteConfigWrite(SITE_CONFIG_NOT_LOADED_MESSAGE)
  }
  emitStatus({ kind: 'saving', source: 'state' })
  const value = unwrapSiteConfigValue(state)
  if (!value) {
    const message = 'CMS payload must be a JSON object.'
    emitStatus({ kind: 'error', source: 'state', at: Date.now(), message })
    throw new Error(message)
  }

  const attemptUpsert = async (): Promise<void> => {
    const expectedUpdatedAt =
      !force && baseVersion ? [baseVersion, ...unconfirmedVersions] : undefined
    const writeVersion = nextSiteConfigVersion(unconfirmedVersions[unconfirmedVersions.length - 1] || baseVersion)
    let res: Response
    try {
      res = await fetch('/api/admin/site-config', {
        method: 'PUT',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value, expectedUpdatedAt, writeVersion }),
      })
    } catch (e) {
      unconfirmedVersions = [...unconfirmedVersions, writeVersion].slice(-4)
      throw e
    }
    const body = (await res.json().catch(() => null)) as {
      success?: boolean
      message?: string
      updatedAt?: string
      conflict?: boolean
    } | null
    if (res.status === 409 && body?.conflict) {
      conflictPending = true
      cancelPendingSiteConfigWrites()
      emitStatus({ kind: 'error', source: 'state', at: Date.now(), message: SITE_CONFIG_CONFLICT_MESSAGE })
      window.setTimeout(() => window.dispatchEvent(new Event(SITE_CONFIG_CONFLICT_EVENT)), 0)
      throw new Error(SITE_CONFIG_CONFLICT_MESSAGE)
    }
    if (!res.ok || !body?.success) {
      if (res.status >= 500) unconfirmedVersions = [...unconfirmedVersions, writeVersion].slice(-4)
      const message =
        (typeof body?.message === 'string' && body.message.trim()) ||
        (res.status === 401
          ? 'Sign in with a Supabase admin email. Legacy local admin cannot save CMS.'
          : `Cloud save failed (${res.status})`)
      console.error('[siteConfig] admin upsert failed:', res.status, body)
      emitStatus({ kind: 'error', source: 'state', at: Date.now(), message })
      throw new Error(message)
    }
    if (body.updatedAt) baseVersion = body.updatedAt
    unconfirmedVersions = []
    conflictPending = false
    appliedRemotePayload = state
    rememberWrite()
    emitStatus({ kind: 'saved', source: 'state', at: Date.now() })
    scheduleLogAdminActivityThrottled('cms-blob:storefront_cms', {
      action: 'cms_content_updated',
      target: STOREFRONT_CMS_CONFIG_KEY,
      description: 'Saved storefront CMS snapshot to site_configs',
    })
  }

  try {
    try {
      await attemptUpsert()
    } catch (first) {
      if (!cloudWritesAllowed) return
      if (!isTransientSiteConfigNetworkError(first)) throw first
      await sleep(UPSERT_NETWORK_RETRY_MS)
      if (!cloudWritesAllowed) return
      await attemptUpsert()
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error'
    const transient = isTransientSiteConfigNetworkError(e)
    const userMessage = transient
      ? 'Cloud save interrupted (dev server busy or offline). Retry shortly — local CMS is unchanged.'
      : message
    if (getLastSiteConfigWriteStatus().kind !== 'error') {
      // Use warn for transient so Next.js Console Error overlay does not treat HMR blips as app bugs.
      if (transient) console.warn('[siteConfig] upsert transient network error', e)
      else console.error('[siteConfig] upsert error', e)
      emitStatus({ kind: 'error', source: 'state', at: Date.now(), message: userMessage })
    }
    throw e instanceof Error ? e : new Error(message)
  }
}

async function pushPersistStringToSupabase(serialized: string, force = false): Promise<void> {
  if (!cloudWritesAllowed) return
  emitStatus({ kind: 'saving', source: 'string' })
  try {
    const parsed = JSON.parse(serialized) as { state?: Record<string, unknown>; version?: number }
    const state = parsed.state
    if (!state || typeof state !== 'object') return
    await upsertSiteConfigValue(state as Record<string, unknown>, force)
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error'
    const transient = isTransientSiteConfigNetworkError(e)
    const userMessage = transient
      ? 'Cloud save interrupted (dev server busy or offline). Retry shortly — local CMS is unchanged.'
      : message
    if (transient) console.warn('[siteConfig] upsert error (string path, transient)', e)
    else console.error('[siteConfig] upsert error', e)
    emitStatus({
      kind: 'error',
      source: 'string',
      at: Date.now(),
      message: userMessage,
    })
    throw e instanceof Error ? e : new Error(message)
  }
}

type SiteConfigFetchOptions = {
  /** Bypass short CDN/browser cache (admin preview / forced remount). */
  forceRefresh?: boolean
}

export type SiteConfigSnapshot = { value: Record<string, unknown>; updatedAt: string | null }

/** Load raw value JSON from Supabase (same shape as persist `state` object). */
export async function fetchSiteConfigValue(opts?: SiteConfigFetchOptions): Promise<Record<string, unknown> | null> {
  const generation = writeGeneration
  const snapshot = await fetchSiteConfigSnapshot(opts)
  if (!snapshot) return null
  // Never roll this tab back to an older snapshot or over an unsaved edit.
  if (isStaleSiteConfigVersion(snapshot.updatedAt, baseVersion)) return null
  if (hasPendingSiteConfigWrite() || generation !== writeGeneration) return null
  if (snapshot.updatedAt && !conflictPending) {
    baseVersion = snapshot.updatedAt
    remoteLoaded = true
  }
  return snapshot.value
}

export async function fetchSiteConfigSnapshot(opts?: SiteConfigFetchOptions): Promise<SiteConfigSnapshot | null> {
  // Tab sleep / offline: do not hit API or Supabase — local CMS cache stays until online.
  if (typeof window !== 'undefined' && isBrowserLikelyOffline()) {
    return null
  }

  let publicRouteTransientFailure = false

  // Primary path: same-origin server route (service-role read). This is most stable on iPad Safari.
  if (typeof window !== 'undefined') {
    try {
      const controller = new AbortController()
      // Slow tablet / LAN dev: 5.5s aborted too many good responses and left stale localStorage visible.
      const timeout = window.setTimeout(() => controller.abort(), 12_000)
      const force =
        Boolean(opts?.forceRefresh) ||
        cloudWritesAllowed ||
        shouldBypassSiteConfigCache(window.location.pathname, readLastWriteAt())
      const url = force
        ? `${resolvePublicSiteConfigUrl()}?cb=${Date.now()}`
        : resolvePublicSiteConfigUrl()
      const res = await fetch(url, {
        // Allow short HTTP cache from /api/site-config/public (s-maxage=30).
        cache: force ? 'no-store' : 'default',
        signal: controller.signal,
      })
      window.clearTimeout(timeout)
      if (res.ok) {
        const body = (await res.json()) as { success?: boolean; value?: unknown; updatedAt?: string | null }
        if (body?.success) {
          const updatedAt = typeof body.updatedAt === 'string' ? body.updatedAt : null
          if (body.value && typeof body.value === 'object' && !Array.isArray(body.value)) {
            return { value: unwrapSiteConfigValue(body.value) ?? {}, updatedAt }
          }
          // Empty row is still a successful canonical fetch; use empty object instead of "not fetched".
          if (body.value == null) {
            return { value: {}, updatedAt }
          }
        }
      }
    } catch (e) {
      // Abort / tab-suspend / offline: skip Supabase fallback (same outage → ERR_ADDRESS_UNREACHABLE spam).
      if (isTransientSiteConfigNetworkError(e)) {
        publicRouteTransientFailure = true
      } else {
        console.warn('[siteConfig] public route fetch error', e)
      }
    }
  }

  if (publicRouteTransientFailure || (typeof window !== 'undefined' && isBrowserLikelyOffline())) {
    return null
  }

  // Fallback: direct browser Supabase read (only when public route failed for a non-network reason).
  try {
    const supabase = siteConfigSupabase()
    const { data, error } = await supabase
      .from('site_configs')
      .select('value, updated_at')
      .eq('config_key', STOREFRONT_CMS_CONFIG_KEY)
      .maybeSingle()

    if (error) {
      if (!isTransientSiteConfigNetworkError(error)) {
        console.warn('[siteConfig] direct fetch:', error.message)
      }
      return null
    }
    const rawValue = data?.value
    const updatedAt = typeof data?.updated_at === 'string' ? data.updated_at : null
    if (!rawValue) return { value: {}, updatedAt }
    const value = unwrapSiteConfigValue(rawValue)
    return value ? { value, updatedAt } : null
  } catch (e) {
    if (!isTransientSiteConfigNetworkError(e)) {
      console.warn('[siteConfig] direct fetch error', e)
    }
  }

  return null
}
