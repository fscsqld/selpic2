import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isSameSiteConfigContent,
  isSameSiteConfigVersion,
  isSiteConfigWriteConflict,
  isStaleSiteConfigVersion,
  nextSiteConfigVersion,
  readExpectedSiteConfigVersions,
  shouldBypassSiteConfigCache,
} from './siteConfigVersion'

vi.mock('@/lib/supabase/browser', () => ({ createSupabaseBrowserClientNoStore: () => ({}) }))
vi.mock('@/lib/loadLogAdminActivity', () => ({ scheduleLogAdminActivityThrottled: () => {} }))

const V1 = '2026-12-31T01:00:00.000+00:00'
const V2 = '2026-12-31T01:05:00.000Z'

describe('site config versions', () => {
  it('compares Postgres and ISO formats', () => {
    expect(isSameSiteConfigVersion(V1, '2026-12-31T01:00:00.000Z')).toBe(true)
    expect(isStaleSiteConfigVersion(V1, V2)).toBe(true)
    expect(isStaleSiteConfigVersion(V2, V1)).toBe(false)
    expect(isStaleSiteConfigVersion(null, V2)).toBe(false)
  })

  it('rejects writes based on an older snapshot only', () => {
    expect(isSiteConfigWriteConflict([V1], V2)).toBe(true)
    expect(isSiteConfigWriteConflict([V1, V2], V2)).toBe(false)
    expect(isSiteConfigWriteConflict([], V2)).toBe(false)
    expect(isSiteConfigWriteConflict([V1], null)).toBe(false)
    expect(readExpectedSiteConfigVersions({ expectedUpdatedAt: 'nope' })).toEqual([])
    expect(readExpectedSiteConfigVersions({ expectedUpdatedAt: V1 })).toEqual([V1])
  })

  it('always moves the version forward', () => {
    expect(Date.parse(nextSiteConfigVersion(V2, 0))).toBe(Date.parse(V2) + 1)
  })

  it('ignores key order', () => {
    expect(isSameSiteConfigContent({ a: 1, b: [{ c: 2, d: undefined }] }, { b: [{ c: 2 }], a: 1 })).toBe(true)
    expect(isSameSiteConfigContent({ a: 1 }, { a: 2 })).toBe(false)
  })

  it('bypasses the cache in admin and right after a save', () => {
    expect(shouldBypassSiteConfigCache('/admin/content', null)).toBe(true)
    expect(shouldBypassSiteConfigCache('/', null)).toBe(false)
    expect(shouldBypassSiteConfigCache('/', 1000, 2000)).toBe(true)
    expect(shouldBypassSiteConfigCache('/', 1000, 1000 + 10 * 60 * 1000)).toBe(false)
  })
})

describe('site config client writes', () => {
  let calls: Array<{ url: string; body: any }>
  let respond: (body: any) => { status: number; json: any }

  beforeEach(() => {
    vi.resetModules()
    calls = []
    const store = new Map<string, string>()
    vi.stubGlobal('window', {
      location: { pathname: '/' },
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
      addEventListener: () => {},
      dispatchEvent: () => true,
      setTimeout,
      clearTimeout,
    })
    vi.stubGlobal('document', { addEventListener: () => {} })
    respond = (body) => ({ status: 200, json: { success: true, updatedAt: body.writeVersion } })
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null
      calls.push({ url, body })
      const r = body ? respond(body) : { status: 200, json: { success: true, updatedAt: V1, value: { a: 1 } } }
      return { ok: r.status < 400, status: r.status, json: async () => r.json }
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  const load = async () => {
    const client = await import('./siteConfigClient')
    client.setSiteConfigCloudWritesAllowed(true)
    return client
  }

  it('refuses to save before the cloud copy is loaded', async () => {
    const client = await load()
    await expect(client.persistSiteConfigStateNow({ a: 1 })).rejects.toThrow(/not loaded/)
    expect(calls).toHaveLength(0)
  })

  it('chains consecutive saves on the latest version', async () => {
    const client = await load()
    client.applyRemoteSiteConfig(V1, () => ({}))
    await Promise.all([client.persistSiteConfigStateNow({ a: 1 }), client.persistSiteConfigStateNow({ a: 2 })])
    expect(calls[0].body.expectedUpdatedAt).toEqual([V1])
    expect(calls[1].body.expectedUpdatedAt).toEqual([calls[0].body.writeVersion])
    expect(client.hasPendingSiteConfigWrite()).toBe(false)
  })

  it('blocks further saves after a conflict until reloaded', async () => {
    const client = await load()
    client.applyRemoteSiteConfig(V1, () => ({}))
    respond = () => ({ status: 409, json: { success: false, conflict: true } })
    await expect(client.persistSiteConfigStateNow({ a: 1 })).rejects.toThrow(/another tab/)
    await expect(client.persistSiteConfigStateNow({ a: 2 })).rejects.toThrow(/another tab/)
    expect(calls).toHaveLength(1)
  })

  it('reads fresh while admin writes are on and ignores older snapshots', async () => {
    const client = await load()
    client.applyRemoteSiteConfig(V2, () => ({}))
    expect(await client.fetchSiteConfigValue()).toBeNull()
    expect(calls[0].url).toContain('cb=')
  })
})
