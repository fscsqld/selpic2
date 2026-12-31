/**
 * Storefront footer link labels and discovery.
 * Keep shopping names aligned with customer-facing titles, and keep
 * Fundraising under Community / Partnerships.
 */

export type StorefrontFooterLink = {
  label: string
  url: string
}

export type StorefrontFooterCmsItem = {
  section?: string
  title?: string
  content?: string
  linkUrl?: string
}

export type StorefrontFooterSlot = {
  index: number
  label: string
  url: string
}

const CUSTOM_DESIGN_PATH = '/custom-design'
const BENEFITS_PATH = '/benefits'
const PROMO_CODES_PATH = '/promo-codes'
const FUNDRAISING_PATH = '/fundraising'

/** Homepage footer when a CMS row is missing. Keep Admin Quick Edit in sync. */
export const FOOTER_COMPANY_DESCRIPTION_FALLBACK =
  'Based in Brisbane, Thoughtfully curated K-beauty and personalised label solutions.'

export const FOOTER_QUICK_LINK_SLOTS: StorefrontFooterSlot[] = [
  { index: 1, label: 'Market S', url: '/hot-goods' },
  { index: 2, label: 'Stickers', url: '/stickers' },
  { index: 3, label: 'Custom Design', url: '/custom-design' },
  { index: 4, label: 'Contact', url: '/contact' },
  { index: 5, label: '', url: '' },
]

export const FOOTER_HELP_LINK_SLOTS: StorefrontFooterSlot[] = [
  { index: 1, label: 'Help Centre', url: '/help' },
  { index: 2, label: 'About Us', url: '/about' },
  { index: 3, label: 'Privacy Policy', url: '/privacy' },
  { index: 4, label: 'Terms and Conditions', url: '/terms' },
  { index: 5, label: 'Refund Policy', url: '/refund' },
  { index: 6, label: 'Benefits', url: '/benefits' },
]

function normalizePath(url: string): string {
  const raw = (url || '').trim()
  if (!raw) return ''
  const path = raw.split('#')[0].split('?')[0]
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1)
  return path
}

/**
 * Footer Quick Links stay short. Page titles can remain Custom Design Studio.
 * Rewrite leftover Customize / Custom Design Studio labels on /custom-design.
 */
export function normalizeCustomDesignFooterLabel(url: string, label: string): string {
  const path = normalizePath(url)
  const text = (label || '').trim()
  if (path !== CUSTOM_DESIGN_PATH) return text
  if (
    !text ||
    /^(customize|custom design|custom design studio|custom design service)$/i.test(text)
  ) {
    return 'Custom Design'
  }
  return text
}

export function normalizeBenefitsFooterLabel(url: string, label: string): string {
  const text = (label || '').trim()
  if (normalizePath(url) !== BENEFITS_PATH) return text
  return 'Benefits'
}

function findFooterCmsItem(
  items: StorefrontFooterCmsItem[],
  title: string
): StorefrontFooterCmsItem | undefined {
  return items.find((item) => item.section === 'footer' && item.title === title)
}

export function resolveFooterQuickEditUrl(
  items: StorefrontFooterCmsItem[],
  baseTitle: string,
  fallbackUrl: string
): string {
  const stored = (findFooterCmsItem(items, `${baseTitle} URL`)?.linkUrl || '').trim()
  return stored || fallbackUrl
}

export function resolveFooterQuickEditLabel(
  items: StorefrontFooterCmsItem[],
  baseTitle: string,
  fallbackLabel: string,
  fallbackUrl: string
): string {
  const stored = (findFooterCmsItem(items, `${baseTitle} Label`)?.content || '').trim()
  const url = resolveFooterQuickEditUrl(items, baseTitle, fallbackUrl)
  const raw = stored || fallbackLabel
  // Optional slots have no default: an empty label hides the link.
  if (!raw && !fallbackLabel) return ''
  if (!fallbackLabel) return normalizeCustomDesignFooterLabel(url, raw)
  return normalizeBenefitsFooterLabel(
    url,
    normalizeCustomDesignFooterLabel(url, raw)
  )
}

export function isHiddenStorefrontFooterHelpLink(link: StorefrontFooterLink): boolean {
  const path = normalizePath(link.url)
  const label = (link.label || '').trim()
  if (!label || !path) return true
  if (path === FUNDRAISING_PATH || /fundraising/i.test(label)) return true
  if (path === PROMO_CODES_PATH || /promo codes/i.test(label)) return true
  return false
}

export function prepareStorefrontFooterQuickLinks(
  links: StorefrontFooterLink[]
): StorefrontFooterLink[] {
  const seen = new Set<string>()
  const out: StorefrontFooterLink[] = []
  for (const link of links) {
    const url = (link.url || '').trim()
    if (!(link.label || '').trim() || !url) continue
    const label = normalizeCustomDesignFooterLabel(url, link.label)
    const key = `${label}|${normalizePath(url)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ label, url })
  }
  return out
}

export function prepareStorefrontFooterHelpLinks(
  links: StorefrontFooterLink[]
): StorefrontFooterLink[] {
  const seen = new Set<string>()
  const out: StorefrontFooterLink[] = []
  for (const link of links) {
    const url = (link.url || '').trim()
    let label = (link.label || '').trim()
    if (normalizePath(url) === BENEFITS_PATH) label = 'Benefits'
    const next = { label, url }
    if (isHiddenStorefrontFooterHelpLink(next)) continue
    const key = `${label}|${normalizePath(url)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(next)
  }
  if (!out.some((link) => normalizePath(link.url) === BENEFITS_PATH)) {
    out.push({ label: 'Benefits', url: BENEFITS_PATH })
  }
  return out
}
