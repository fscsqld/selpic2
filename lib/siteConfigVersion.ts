/**
 * Version checks for the single `storefront_cms` blob.
 * A save based on an older snapshot must not overwrite a newer one.
 */

/** How long after an admin save this browser bypasses the CDN cache (s-maxage 60 + SWR 300). */
export const SITE_CONFIG_FRESH_READ_WINDOW_MS = 6 * 60 * 1000

export const SITE_CONFIG_CONFLICT_MESSAGE =
  'Content was changed in another tab or device. The latest version has been loaded. Please redo your change.'

export const SITE_CONFIG_NOT_LOADED_MESSAGE =
  'Latest content has not loaded from the cloud yet. Wait a moment or refresh, then try again.'

export function parseSiteConfigVersion(value: unknown): number | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

export function isSameSiteConfigVersion(a: unknown, b: unknown): boolean {
  const left = parseSiteConfigVersion(a)
  const right = parseSiteConfigVersion(b)
  return left !== null && right !== null && left === right
}

/** True when `incoming` is strictly older than the snapshot this tab already holds. */
export function isStaleSiteConfigVersion(incoming: unknown, known: unknown): boolean {
  const next = parseSiteConfigVersion(incoming)
  const current = parseSiteConfigVersion(known)
  return next !== null && current !== null && next < current
}

/** Accepted base versions from a write body. Empty means an unconditional write. */
export function readExpectedSiteConfigVersions(body: unknown): string[] {
  if (!body || typeof body !== 'object') return []
  const raw = (body as { expectedUpdatedAt?: unknown }).expectedUpdatedAt
  const list = Array.isArray(raw) ? raw : [raw]
  return list
    .filter((v): v is string => parseSiteConfigVersion(v) !== null)
    .slice(0, 5)
}

export function isSiteConfigWriteConflict(expected: string[], current: unknown): boolean {
  if (expected.length === 0) return false
  if (parseSiteConfigVersion(current) === null) return false
  return !expected.some((version) => isSameSiteConfigVersion(version, current))
}

/** Client-chosen version, always newer than the base so a lost response can be recognised. */
export function nextSiteConfigVersion(base: unknown, now = Date.now()): string {
  const baseMs = parseSiteConfigVersion(base)
  return new Date(baseMs !== null && now <= baseMs ? baseMs + 1 : now).toISOString()
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as object).sort()) {
      out[key] = sortKeys((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

/** jsonb reorders keys, so compare with sorted keys. */
export function isSameSiteConfigContent(a: unknown, b: unknown): boolean {
  try {
    return (
      JSON.stringify(sortKeys(JSON.parse(JSON.stringify(a ?? null)))) ===
      JSON.stringify(sortKeys(JSON.parse(JSON.stringify(b ?? null))))
    )
  } catch {
    return false
  }
}

export function shouldBypassSiteConfigCache(
  pathname: string,
  lastWriteAt: number | null,
  now = Date.now()
): boolean {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return true
  if (!lastWriteAt || !Number.isFinite(lastWriteAt)) return false
  const age = now - lastWriteAt
  return age >= 0 && age < SITE_CONFIG_FRESH_READ_WINDOW_MS
}
