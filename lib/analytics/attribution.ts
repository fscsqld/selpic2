export const UTM_VALUE_MAX = 80
export const REFERRER_MAX = 500

export type AttributionFields = {
  utm_source?: string | null
  utm_medium?: string | null
  utm_campaign?: string | null
  utm_content?: string | null
  utm_term?: string | null
  referrer?: string | null
}

export type ClassifiedSource = {
  source: string
  medium: string
  campaign: string
  content: string
  term: string
}

const SHOP_HOSTS = new Set(['selpic.com.au', 'www.selpic.com.au', 'localhost', '127.0.0.1', '::1'])

const HOST_SOURCE_RULES: Array<{ test: (host: string) => boolean; source: string; medium: string }> = [
  { test: (host) => host === 'google.com' || host.endsWith('.google.com') || /(^|\.)google\.[a-z.]+$/.test(host), source: 'google', medium: 'organic' },
  { test: (host) => host === 'instagram.com' || host.endsWith('.instagram.com'), source: 'instagram', medium: 'social' },
  { test: (host) => host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.com' || host.endsWith('.fb.com'), source: 'facebook', medium: 'social' },
  { test: (host) => host === 'tiktok.com' || host.endsWith('.tiktok.com'), source: 'tiktok', medium: 'social' },
  { test: (host) => host === 'twitter.com' || host.endsWith('.twitter.com') || host === 'x.com' || host.endsWith('.x.com') || host === 't.co', source: 'x', medium: 'social' },
  { test: (host) => host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be', source: 'youtube', medium: 'social' },
  { test: (host) => host === 'bing.com' || host.endsWith('.bing.com'), source: 'bing', medium: 'organic' },
]

function decodeMaybe(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

export function sanitizeUtmValue(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const cleaned = decodeMaybe(raw)
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .toLowerCase()
  if (!cleaned) return ''
  return cleaned.slice(0, UTM_VALUE_MAX)
}

export function sanitizeReferrer(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > REFERRER_MAX) return ''
  if (!/^https?:\/\//i.test(trimmed)) return ''
  return trimmed.slice(0, REFERRER_MAX)
}

export function parseUtmFromSearch(search: string): ClassifiedSource {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  return {
    source: sanitizeUtmValue(params.get('utm_source') || ''),
    medium: sanitizeUtmValue(params.get('utm_medium') || ''),
    campaign: sanitizeUtmValue(params.get('utm_campaign') || ''),
    content: sanitizeUtmValue(params.get('utm_content') || ''),
    term: sanitizeUtmValue(params.get('utm_term') || ''),
  }
}

export function referrerHost(referrer: unknown): string {
  const safe = sanitizeReferrer(referrer)
  if (!safe) return ''
  try {
    return new URL(safe).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return ''
  }
}

export function isShopHost(host: string): boolean {
  const h = host.toLowerCase()
  if (!h) return false
  if (SHOP_HOSTS.has(h)) return true
  return h.endsWith('.selpic.com.au')
}

export function isShopReferrer(referrer: unknown): boolean {
  return isShopHost(referrerHost(referrer))
}

function hostWithoutWww(host: string): string {
  return host.startsWith('www.') ? host.slice(4) : host
}

export function classifyTrafficSource(input: AttributionFields): ClassifiedSource {
  const utmSource = sanitizeUtmValue(input.utm_source || '')
  const utmMedium = sanitizeUtmValue(input.utm_medium || '')
  const campaign = sanitizeUtmValue(input.utm_campaign || '')
  const content = sanitizeUtmValue(input.utm_content || '')
  const term = sanitizeUtmValue(input.utm_term || '')

  if (utmSource) {
    return {
      source: utmSource,
      medium: utmMedium,
      campaign,
      content,
      term,
    }
  }

  const host = referrerHost(input.referrer)
  if (!host || isShopHost(host)) {
    return { source: 'Direct', medium: '', campaign: '', content: '', term: '' }
  }

  for (const rule of HOST_SOURCE_RULES) {
    if (rule.test(host)) {
      return { source: rule.source, medium: rule.medium, campaign: '', content: '', term: '' }
    }
  }

  return {
    source: hostWithoutWww(host).slice(0, UTM_VALUE_MAX) || 'Unknown',
    medium: 'referral',
    campaign: '',
    content: '',
    term: '',
  }
}

export function isDirectSource(classified: ClassifiedSource): boolean {
  return classified.source === 'Direct' && !classified.medium && !classified.campaign
}

export function sourceRowKey(classified: ClassifiedSource): string {
  return `${classified.source}\t${classified.medium}\t${classified.campaign}`
}
