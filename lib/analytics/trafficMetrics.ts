import {
  classifyTrafficSource,
  isDirectSource,
  sourceRowKey,
  type ClassifiedSource,
} from './attribution'

export const TRAFFIC_VISITOR_RE = /^[a-zA-Z0-9_-]{8,64}$/

export type TrafficPageviewRow = {
  day?: string | null
  visitor_id?: string | null
  path?: string | null
  is_internal?: boolean | null
  referrer?: string | null
  utm_source?: string | null
  utm_medium?: string | null
  utm_campaign?: string | null
  utm_content?: string | null
  utm_term?: string | null
  created_at?: string | null
}

export type DailyTrafficMetrics = {
  day: string
  pageviews: number
  uniqueVisitors: number
  shopVisitors: number
  internalVisitors: number
}

export type TrafficFunnel = {
  visit: number
  product: number
  cart: number
  checkout: number
}

export type PeriodTrafficMetrics = {
  pageviews: number
  allVisitors: number
  shopVisitors: number
  internalVisitors: number
  funnel: TrafficFunnel
}

export type TrafficMetricsResult = {
  daily: DailyTrafficMetrics[]
  period: PeriodTrafficMetrics
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

export function isInternalTrafficUserAgent(ua: string): boolean {
  if (!ua) return false
  return /(?:^|[\s;])Cursor\//i.test(ua)
}

export function isProductInterestPath(path: string): boolean {
  return (
    path === '/hot-goods' ||
    path.startsWith('/hot-goods/') ||
    path === '/stickers' ||
    path.startsWith('/stickers/') ||
    path.startsWith('/products/') ||
    path === '/custom-design' ||
    path.startsWith('/custom-design/')
  )
}

export function isCartPath(path: string): boolean {
  return path === '/cart' || path.startsWith('/cart/')
}

export function isCheckoutPath(path: string): boolean {
  return path === '/checkout' || path.startsWith('/checkout/')
}

function emptyDaily(day: string): DailyTrafficMetrics {
  return {
    day,
    pageviews: 0,
    uniqueVisitors: 0,
    shopVisitors: 0,
    internalVisitors: 0,
  }
}

function normalizeDay(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const day = raw.slice(0, 10)
  return DAY_RE.test(day) ? day : ''
}

function normalizeVisitorId(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const id = raw.trim()
  return TRAFFIC_VISITOR_RE.test(id) ? id : ''
}

function normalizePath(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const path = raw.trim().split('?')[0].split('#')[0]
  return path.startsWith('/') ? path : ''
}

/**
 * Period unique visitors are distinct browser IDs in the range.
 * Summing daily UV would count a returning browser once per day.
 */
export function buildTrafficMetrics(
  rows: TrafficPageviewRow[],
  days: string[],
  markedInternalIds: Iterable<string> = []
): TrafficMetricsResult {
  const marked = new Set(
    [...markedInternalIds].map((id) => String(id || '').trim()).filter((id) => TRAFFIC_VISITOR_RE.test(id))
  )

  const flaggedInternal = new Set<string>()
  for (const row of rows) {
    const id = normalizeVisitorId(row.visitor_id)
    if (id && row.is_internal === true) flaggedInternal.add(id)
  }

  const isInternalVisitor = (id: string) => marked.has(id) || flaggedInternal.has(id)

  const daySet = new Set(days.filter((day) => DAY_RE.test(day)))
  const dailyMap = new Map<string, { pageviews: number; all: Set<string>; shop: Set<string>; internal: Set<string> }>()
  for (const day of daySet) {
    dailyMap.set(day, { pageviews: 0, all: new Set(), shop: new Set(), internal: new Set() })
  }

  const periodAll = new Set<string>()
  const periodShop = new Set<string>()
  const periodInternal = new Set<string>()
  const product = new Set<string>()
  const cart = new Set<string>()
  const checkout = new Set<string>()
  let pageviews = 0

  for (const row of rows) {
    const day = normalizeDay(row.day)
    const id = normalizeVisitorId(row.visitor_id)
    const path = normalizePath(row.path)
    if (!day) continue
    if (!dailyMap.has(day)) {
      dailyMap.set(day, { pageviews: 0, all: new Set(), shop: new Set(), internal: new Set() })
    }
    const bucket = dailyMap.get(day)!
    bucket.pageviews += 1
    pageviews += 1
    if (!id) continue

    bucket.all.add(id)
    periodAll.add(id)
    if (isInternalVisitor(id)) {
      bucket.internal.add(id)
      periodInternal.add(id)
      continue
    }

    bucket.shop.add(id)
    periodShop.add(id)
    if (isProductInterestPath(path)) product.add(id)
    if (isCartPath(path)) cart.add(id)
    if (isCheckoutPath(path)) checkout.add(id)
  }

  const daily = [...dailyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, bucket]) => ({
      day,
      pageviews: bucket.pageviews,
      uniqueVisitors: bucket.all.size,
      shopVisitors: bucket.shop.size,
      internalVisitors: bucket.internal.size,
    }))

  return {
    daily: daily.length ? daily : days.map(emptyDaily),
    period: {
      pageviews,
      allVisitors: periodAll.size,
      shopVisitors: periodShop.size,
      internalVisitors: periodInternal.size,
      funnel: {
        visit: periodShop.size,
        product: product.size,
        cart: cart.size,
        checkout: checkout.size,
      },
    },
  }
}

export function conversionPct(orders: number, visitors: number): number {
  if (!(visitors > 0) || !(orders >= 0)) return 0
  return Number(((orders / visitors) * 100).toFixed(2))
}

export function funnelRatePct(current: number, previous: number): number {
  if (!(previous > 0) || !(current >= 0)) return 0
  return Number(((current / previous) * 100).toFixed(1))
}

export type TrafficSourceMetricsRow = {
  source: string
  medium: string
  campaign: string
  shopVisitors: number
  product: number
  cart: number
  checkout: number
}

export type TrafficSourceMetrics = {
  rows: TrafficSourceMetricsRow[]
  shopVisitors: number
}

function rowSortKey(row: TrafficPageviewRow): string {
  const created = typeof row.created_at === 'string' ? row.created_at : ''
  const day = normalizeDay(row.day)
  return `${created || day}\t${day}`
}

function classifyRow(row: TrafficPageviewRow): ClassifiedSource {
  return classifyTrafficSource({
    utm_source: row.utm_source,
    utm_medium: row.utm_medium,
    utm_campaign: row.utm_campaign,
    utm_content: row.utm_content,
    utm_term: row.utm_term,
    referrer: row.referrer,
  })
}

function resolveVisitorSource(rows: TrafficPageviewRow[]): ClassifiedSource {
  const ordered = [...rows].sort((a, b) => rowSortKey(a).localeCompare(rowSortKey(b)))
  for (const row of ordered) {
    const classified = classifyRow(row)
    if (!isDirectSource(classified)) return classified
  }
  return { source: 'Direct', medium: '', campaign: '', content: '', term: '' }
}

/**
 * First non-direct source in the selected period, one bucket per shop visitor.
 * Source shop-visitor totals must equal period shop visitors.
 */
export function buildTrafficSources(
  rows: TrafficPageviewRow[],
  markedInternalIds: Iterable<string> = []
): TrafficSourceMetrics {
  const marked = new Set(
    [...markedInternalIds].map((id) => String(id || '').trim()).filter((id) => TRAFFIC_VISITOR_RE.test(id))
  )
  const flaggedInternal = new Set<string>()
  for (const row of rows) {
    const id = normalizeVisitorId(row.visitor_id)
    if (id && row.is_internal === true) flaggedInternal.add(id)
  }
  const isInternalVisitor = (id: string) => marked.has(id) || flaggedInternal.has(id)

  const byVisitor = new Map<string, TrafficPageviewRow[]>()
  for (const row of rows) {
    const id = normalizeVisitorId(row.visitor_id)
    if (!id || isInternalVisitor(id)) continue
    const list = byVisitor.get(id) || []
    list.push(row)
    byVisitor.set(id, list)
  }

  const buckets = new Map<
    string,
    { classified: ClassifiedSource; shop: Set<string>; product: Set<string>; cart: Set<string>; checkout: Set<string> }
  >()

  for (const [id, visitorRows] of byVisitor) {
    const classified = resolveVisitorSource(visitorRows)
    const key = sourceRowKey(classified)
    if (!buckets.has(key)) {
      buckets.set(key, {
        classified,
        shop: new Set(),
        product: new Set(),
        cart: new Set(),
        checkout: new Set(),
      })
    }
    const bucket = buckets.get(key)!
    bucket.shop.add(id)
    for (const row of visitorRows) {
      const path = normalizePath(row.path)
      if (isProductInterestPath(path)) bucket.product.add(id)
      if (isCartPath(path)) bucket.cart.add(id)
      if (isCheckoutPath(path)) bucket.checkout.add(id)
    }
  }

  const sourceRows = [...buckets.values()]
    .map((bucket) => ({
      source: bucket.classified.source,
      medium: bucket.classified.medium,
      campaign: bucket.classified.campaign,
      shopVisitors: bucket.shop.size,
      product: bucket.product.size,
      cart: bucket.cart.size,
      checkout: bucket.checkout.size,
    }))
    .sort((a, b) => b.shopVisitors - a.shopVisitors || a.source.localeCompare(b.source) || a.campaign.localeCompare(b.campaign))

  return {
    rows: sourceRows,
    shopVisitors: byVisitor.size,
  }
}
