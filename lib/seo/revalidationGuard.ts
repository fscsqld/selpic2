/**
 * Prerendered storefront pages and the sitemap refresh in the background (`revalidate`).
 * If a refresh cannot read live data, throwing keeps the last good copy cached.
 * Builds and local dev keep their fallbacks so a blip never fails a deploy.
 */
export function shouldKeepLastGoodRender(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL_ENV === 'production' && env.NEXT_PHASE !== 'phase-production-build'
}

export function keepLastGoodRender(what: string): void {
  if (shouldKeepLastGoodRender()) {
    throw new Error(`[storefront] ${what} unavailable; keeping the last good render`)
  }
}
