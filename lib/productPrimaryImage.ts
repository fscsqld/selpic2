import { canonicalStorefrontMediaUrl } from './storefrontMediaProxy'

const VIDEO_EXT = /\.(mp4|webm|ogg|ogv|avi|mov|wmv|flv|m4v|3gp|mkv|mpg|mpeg|m3u8)$/i

/** True when a product media URL points at a video file. */
export function isProductVideoUrl(url?: string | null): boolean {
  if (typeof url !== 'string' || !url.trim()) return false
  const t = canonicalStorefrontMediaUrl(url)
  if (/^data:video\//i.test(t)) return true
  const path = t.split('#')[0].split('?')[0]
  return VIDEO_EXT.test(path)
}

/** Persistable (https or /path) still image. */
export function isPersistableStillImageUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false
  const t = canonicalStorefrontMediaUrl(url)
  if (!t || t.startsWith('undefined')) return false
  if (!(t.startsWith('http://') || t.startsWith('https://') || t.startsWith('/'))) return false
  return !isProductVideoUrl(t)
}

type ProductImages = { image?: string | null; fallbackImage?: string | null }

const key = (url?: string | null) => (typeof url === 'string' && url.trim() ? canonicalStorefrontMediaUrl(url.trim()) : '')

/**
 * Catalog sync publishes `fallbackImage` ahead of `image`. When an edit replaces the main
 * image with a new still and leaves the old fallback untouched, drop that fallback so the
 * new image is shown. Untouched products keep their stored precedence.
 */
export function fallbackImageAfterEdit(before: ProductImages, after: ProductImages): string | undefined {
  const fallback = after.fallbackImage ?? undefined
  if (!key(fallback) || key(fallback) !== key(before.fallbackImage)) return fallback
  if (key(after.image) === key(before.image)) return fallback
  return isPersistableStillImageUrl(after.image) ? '' : fallback
}
