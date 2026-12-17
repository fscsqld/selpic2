export const TRAFFIC_VISITOR_RE = /^[a-zA-Z0-9_-]{8,64}$/

export type TrafficPageviewRow = {
  day?: string | null
  visitor_id?: string | null
  path?: string | null
  is_internal?: boolean | null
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
