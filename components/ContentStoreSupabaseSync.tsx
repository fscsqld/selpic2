'use client'

import { useEffect, useRef } from 'react'
import {
  SITE_CONFIG_CONFLICT_EVENT,
  applyRemoteSiteConfig,
  fetchSiteConfigSnapshot,
  flushPendingSiteConfigState,
  getSiteConfigBaseVersion,
  getSiteConfigWriteGeneration,
  hasLoadedRemoteSiteConfig,
  hasPendingSiteConfigWrite,
} from '@/lib/siteConfigClient'
import { isSameSiteConfigVersion, isStaleSiteConfigVersion } from '@/lib/siteConfigVersion'
import { createSupabaseBrowserClient } from '@/lib/supabase/browser'
import {
  mergeRemoteSiteConfigForStoreApply,
  partializedSiteConfigForPersist,
  normalizeRehydratedContentStoreState,
  useContentStore,
} from '@/lib/contentStore'
import { markSiteConfigRemoteFetchSettled } from '@/components/SiteConfigStoreAutosave'
import { SELPIC_CMS_BUILD_APPLIED_SESSION_KEY } from '@/lib/siteConfigConstants'
import {
  isBrowserLikelyOffline,
  waitForNetworkWake,
} from '@/lib/siteConfigNetworkError'

/** After initial retries, periodic merge with Supabase. Realtime + visibility handle most updates; this is a safety net (not every 8s — saves battery and server load on tablets). */
const BACKGROUND_SITE_CONFIG_POLL_MS = 120_000

/** Defer realtime past Lighthouse initial-load window; poll already syncs CMS. */
const REALTIME_SUBSCRIBE_DELAY_MS = 12_000

/**
 * After mount, loads storefront CMS from Supabase `site_configs` via `fetchSiteConfigValue()`
 * in `@/lib/siteConfigClient` — same Supabase URL/anon key and `cache: 'no-store'` fetch as saves.
 */
export default function ContentStoreSupabaseSync() {
  const ran = useRef(false)
  const lastRemoteSignature = useRef<string>('')
  const remoteMergeSucceeded = useRef(false)
  const disableRemoteSync = (process.env.NEXT_PUBLIC_DISABLE_REMOTE_CMS_SYNC || '').trim() === '1'

  useEffect(() => {
    if (ran.current) return
    ran.current = true

    if (disableRemoteSync) {
      try {
        useContentStore.getState().setSiteConfigRemoteSynced(true)
      } catch {
        // ignore
      }
      // Diagnostic mode: ignore Supabase CMS and keep bundle/local defaults.
      markSiteConfigRemoteFetchSettled(false)
      return
    }

    const deployVersion = (process.env.NEXT_PUBLIC_DEPLOY_VERSION || '').trim()
    if (typeof window !== 'undefined' && deployVersion) {
      try {
        const applied = window.sessionStorage.getItem(SELPIC_CMS_BUILD_APPLIED_SESSION_KEY)
        if (applied !== deployVersion) {
          lastRemoteSignature.current = ''
        }
      } catch {
        lastRemoteSignature.current = ''
      }
    }

    const setSynced = (v: boolean) => {
      try {
        useContentStore.getState().setSiteConfigRemoteSynced(v)
      } catch {
        // ignore
      }
    }

    let disposed = false
    const isAdminPath = () => {
      const path = window.location.pathname
      return path === '/admin' || path.startsWith('/admin/')
    }

    const applyRemoteIfChanged = async (afterConflict = false): Promise<boolean> => {
      if (isBrowserLikelyOffline()) return false
      // An unsaved edit in this tab wins over a background refresh.
      if (!afterConflict && hasLoadedRemoteSiteConfig() && hasPendingSiteConfigWrite()) {
        remoteMergeSucceeded.current = true
        return true
      }
      const generation = getSiteConfigWriteGeneration()
      const snapshot = await fetchSiteConfigSnapshot({ forceRefresh: afterConflict || isAdminPath() })
      if (!snapshot) return false
      if (disposed) return true
      if (hasLoadedRemoteSiteConfig()) {
        const base = getSiteConfigBaseVersion()
        const superseded =
          hasPendingSiteConfigWrite() ||
          generation !== getSiteConfigWriteGeneration() ||
          isStaleSiteConfigVersion(snapshot.updatedAt, base) ||
          // Same version on admin: keep local state (own save, or an edit whose save failed).
          (isAdminPath() && !afterConflict && isSameSiteConfigVersion(snapshot.updatedAt, base))
        if (superseded && !(afterConflict && !hasPendingSiteConfigWrite())) {
          remoteMergeSucceeded.current = true
          setSynced(true)
          return true
        }
      }
      const remote = snapshot.value
      const signature = JSON.stringify(remote)
      if (!afterConflict && signature === lastRemoteSignature.current && isSameSiteConfigVersion(snapshot.updatedAt, getSiteConfigBaseVersion())) {
        setSynced(true)
        if (typeof window !== 'undefined' && deployVersion) {
          try {
            if (window.sessionStorage.getItem(SELPIC_CMS_BUILD_APPLIED_SESSION_KEY) !== deployVersion) {
              window.sessionStorage.setItem(SELPIC_CMS_BUILD_APPLIED_SESSION_KEY, deployVersion)
            }
          } catch {
            // ignore
          }
        }
        return true
      }
      lastRemoteSignature.current = signature

      const current = useContentStore.getState()
      // Supabase is canonical (private/incognito: no localStorage — must not keep bundle defaults over remote arrays).
      const merged = mergeRemoteSiteConfigForStoreApply(remote as Record<string, unknown>, current)
      normalizeRehydratedContentStoreState(merged)
      applyRemoteSiteConfig(snapshot.updatedAt, () => {
        useContentStore.setState(merged)
        return partializedSiteConfigForPersist(useContentStore.getState())
      })
      remoteMergeSucceeded.current = true
      markSiteConfigRemoteFetchSettled(true, remote)
      setSynced(true)
      try {
        // Ensure local browser cache cannot keep stale CMS values after remote sync.
        const payload = {
          state: partializedSiteConfigForPersist(useContentStore.getState()),
          version: 0,
        }
        window.localStorage.setItem('content-store', JSON.stringify(payload))
      } catch (e) {
        console.warn('[siteConfig] failed to persist synced content-store locally', e)
      }
      if (typeof window !== 'undefined' && deployVersion) {
        try {
          window.sessionStorage.setItem(SELPIC_CMS_BUILD_APPLIED_SESSION_KEY, deployVersion)
        } catch {
          // ignore
        }
      }
      return true
    }

    let pollTimer: ReturnType<typeof setInterval> | undefined
    let realtimeTimer: ReturnType<typeof setTimeout> | undefined
    let realtimeChannel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>['channel']> | undefined
    let realtimeClient: ReturnType<typeof createSupabaseBrowserClient> | undefined

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return
      // After tab freeze / laptop sleep, wait for sockets to unsuspend (avoids ERR_NETWORK_IO_SUSPENDED).
      void (async () => {
        await waitForNetworkWake(400)
        if (document.visibilityState !== 'visible' || isBrowserLikelyOffline()) return
        await applyRemoteIfChanged()
      })()
    }

    /** iOS Safari back-forward cache: restore old JS + localStorage; force a fresh CMS merge. */
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        lastRemoteSignature.current = ''
      }
      try {
        if (deployVersion && window.sessionStorage.getItem(SELPIC_CMS_BUILD_APPLIED_SESSION_KEY) !== deployVersion) {
          lastRemoteSignature.current = ''
        }
      } catch {
        // ignore
      }
      void (async () => {
        await waitForNetworkWake(e.persisted ? 500 : 200)
        if (isBrowserLikelyOffline()) return
        await applyRemoteIfChanged()
      })()
    }

    // Register immediately so bfcache restore and tab switches refetch without waiting on network.
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pageshow', onPageShow as EventListener)

    /** Slow mobile / flaky networks: retry until success or budget elapses (avoid stale localStorage as "the site"). */
    const onOnline = () => {
      void (async () => {
        await waitForNetworkWake(300)
        await applyRemoteIfChanged()
      })()
    }
    window.addEventListener('online', onOnline)

    const onConflict = () => {
      void applyRemoteIfChanged(true)
    }
    window.addEventListener(SITE_CONFIG_CONFLICT_EVENT, onConflict)

    /** Must allow ~2× slow `/api/site-config/public` attempts (see siteConfigClient fetch timeout). */
    const INITIAL_FETCH_BUDGET_MS = 45_000

    void (async () => {
      try {
        const deadline = Date.now() + INITIAL_FETCH_BUDGET_MS
        let attempt = 0
        while (Date.now() < deadline) {
          if (isBrowserLikelyOffline()) {
            // Wait for `online` event instead of burning the budget on suspended I/O.
            break
          }
          attempt += 1
          const ok = await applyRemoteIfChanged()
          if (ok) break
          const remaining = deadline - Date.now()
          if (remaining <= 0) break
          const backoff = Math.min(400 + attempt * 450, 5_500)
          await new Promise((r) => setTimeout(r, Math.min(backoff, remaining)))
        }
      } finally {
        // Never upsert bundle defaults over Supabase when the remote row was never read (mobile/offline).
        markSiteConfigRemoteFetchSettled(remoteMergeSucceeded.current)
        if (disposed) return
        // Keep local/deployed tabs converged when realtime misses (flaky Wi‑Fi / Safari).
        pollTimer = setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
          void applyRemoteIfChanged()
        }, BACKGROUND_SITE_CONFIG_POLL_MS)

        // Delay realtime past initial Lighthouse load — WS DNS failures otherwise spam console.
        realtimeTimer = setTimeout(() => {
          try {
            realtimeClient = createSupabaseBrowserClient()
            const channelName = `site-configs-live-sync-${Date.now()}`
            let channelTeardownStarted = false
            const teardownRealtimeChannel = () => {
              // removeChannel → CLOSED status → this callback again = Maximum call stack.
              if (channelTeardownStarted) return
              channelTeardownStarted = true
              const client = realtimeClient
              const channel = realtimeChannel
              realtimeChannel = undefined
              if (!client || !channel) return
              try {
                void client.removeChannel(channel)
              } catch {
                // ignore
              }
            }
            realtimeChannel = realtimeClient
              .channel(channelName)
              .on(
                'postgres_changes',
                {
                  event: '*',
                  schema: 'public',
                  table: 'site_configs',
                  filter: 'config_key=eq.storefront_cms',
                },
                () => {
                  void applyRemoteIfChanged()
                }
              )
              .subscribe((status) => {
                // CLOSED is the result of removeChannel — do not remove again.
                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                  teardownRealtimeChannel()
                } else if (status === 'CLOSED') {
                  realtimeChannel = undefined
                }
              })
          } catch {
            // Poll continues — do not console.error (Lighthouse BP).
          }
        }, REALTIME_SUBSCRIBE_DELAY_MS)
      }
    })()

    return () => {
      disposed = true
      ran.current = false
      window.removeEventListener(SITE_CONFIG_CONFLICT_EVENT, onConflict)
      if (pollTimer) clearInterval(pollTimer)
      if (realtimeTimer) clearTimeout(realtimeTimer)
      if (realtimeChannel) {
        try {
          if (realtimeClient?.removeChannel) {
            void realtimeClient.removeChannel(realtimeChannel)
          } else {
            realtimeChannel.unsubscribe()
          }
        } catch {
          // ignore
        }
      }
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pageshow', onPageShow as EventListener)
      window.removeEventListener('online', onOnline)
      flushPendingSiteConfigState()
    }
  }, [disableRemoteSync])

  return null
}
