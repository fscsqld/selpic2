'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  Calendar,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  Users,
} from 'lucide-react'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import AdminRoute from '@/components/AdminRoute'
import AdminPageHeader from '@/components/AdminPageHeader'
import SafeResponsiveChart from '@/components/admin/SafeResponsiveChart'
import { logAdminActivity } from '@/lib/logAdminActivity'
import { useStore } from '@/lib/store'
import { listSydneyDaysInclusive, toSydneyDay } from '@/lib/analytics/sydney-day'
import { conversionPct, funnelRatePct } from '@/lib/analytics/trafficMetrics'

type DailyTraffic = {
  day: string
  pageviews: number
  uniqueVisitors: number
  shopVisitors?: number
  internalVisitors?: number
}

type TrafficFunnel = {
  visit: number
  product: number
  cart: number
  checkout: number
}

type TrafficSourceRow = {
  source: string
  medium: string
  campaign: string
  shopVisitors: number
  product: number
  cart: number
  checkout: number
}

type TrafficResponse = {
  ok: boolean
  timezone?: string
  from?: string
  to?: string
  today?: DailyTraffic
  yesterday?: DailyTraffic
  daily?: DailyTraffic[]
  period?: {
    pageviews: number
    allVisitors: number
    shopVisitors: number
    internalVisitors: number
    funnel: TrafficFunnel
  }
  sources?: TrafficSourceRow[]
  setup?: {
    internalTableReady?: boolean
    internalColumnReady?: boolean
    attributionColumnReady?: boolean
    details?: string
  }
  error?: string
  details?: string
}

type InternalVisitor = {
  visitorId: string
  note: string
  createdAt: string
  createdBy: string
}

function sydneyDayFromOrderIso(iso: string): string {
  return toSydneyDay(iso)
}

function shopCount(row?: DailyTraffic | null): number {
  if (!row) return 0
  return typeof row.shopVisitors === 'number' ? row.shopVisitors : row.uniqueVisitors || 0
}

function dash(value?: string | null): string {
  return value && value.trim() ? value : '—'
}

export default function AdminTrafficPage() {
  return (
    <AdminRoute requiredPermissions={['traffic:read']}>
      <AdminTrafficPageContent />
    </AdminRoute>
  )
}

function AdminTrafficPageContent() {
  const { orders } = useStore()
  const [daysBack, setDaysBack] = useState(30)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [payload, setPayload] = useState<TrafficResponse | null>(null)
  const [internalVisitors, setInternalVisitors] = useState<InternalVisitor[]>([])
  const [internalReady, setInternalReady] = useState(true)
  const [internalNote, setInternalNote] = useState<string | null>(null)
  const [pasteId, setPasteId] = useState('')
  const [savingInternal, setSavingInternal] = useState(false)

  const loadInternal = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/analytics/internal-visitors', {
        cache: 'no-store',
        credentials: 'include',
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        tableReady?: boolean
        visitors?: InternalVisitor[]
        details?: string
      }
      if (!res.ok || !data?.ok) {
        setInternalVisitors([])
        setInternalReady(false)
        setInternalNote(data?.details || 'Internal visitor list is unavailable.')
        return
      }
      setInternalReady(data.tableReady !== false)
      setInternalVisitors(Array.isArray(data.visitors) ? data.visitors : [])
      setInternalNote(data.tableReady === false ? data.details || null : null)
    } catch {
      setInternalVisitors([])
      setInternalReady(false)
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/analytics/traffic?days=${daysBack}`, {
        cache: 'no-store',
        credentials: 'include',
      })
      const data = (await res.json().catch(() => ({}))) as TrafficResponse
      if (!res.ok || !data?.ok) {
        setPayload(null)
        setError(
          typeof data?.details === 'string'
            ? data.details
            : typeof data?.error === 'string'
              ? data.error
              : 'Failed to load traffic'
        )
        return
      }
      setPayload(data)
    } catch {
      setPayload(null)
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }, [daysBack])

  useEffect(() => {
    void load()
    void loadInternal()
  }, [load, loadInternal])

  const chartRows = useMemo(() => {
    const daily = payload?.daily || []
    const from = payload?.from
    const to = payload?.to
    const dayList =
      from && to ? listSydneyDaysInclusive(from, to) : daily.map((d) => d.day)

    const trafficByDay = new Map(daily.map((d) => [d.day, d]))
    const ordersByDay = new Map<string, { orders: number; revenue: number }>()

    for (const order of orders || []) {
      if (!order || order.status === 'cancelled') continue
      const day = sydneyDayFromOrderIso(order.createdAtIso || '')
      if (!day) continue
      if (from && day < from) continue
      if (to && day > to) continue
      const prev = ordersByDay.get(day) || { orders: 0, revenue: 0 }
      prev.orders += 1
      prev.revenue += Number(order.total) || 0
      ordersByDay.set(day, prev)
    }

    return dayList.map((day) => {
      const t = trafficByDay.get(day)
      const o = ordersByDay.get(day)
      const uniqueVisitors = t?.uniqueVisitors || 0
      const shopVisitors = shopCount(t)
      const orderCount = o?.orders || 0
      return {
        day,
        uniqueVisitors,
        shopVisitors,
        internalVisitors: t?.internalVisitors || 0,
        pageviews: t?.pageviews || 0,
        orders: orderCount,
        revenue: Number((o?.revenue || 0).toFixed(2)),
        conversionPct: conversionPct(orderCount, shopVisitors),
      }
    })
  }, [orders, payload])

  const totals = useMemo(() => {
    return chartRows.reduce(
      (acc, row) => {
        acc.pageviews += row.pageviews
        acc.orders += row.orders
        acc.revenue += row.revenue
        return acc
      },
      { pageviews: 0, orders: 0, revenue: 0 }
    )
  }, [chartRows])

  const periodShopVisitors = payload?.period?.shopVisitors ?? 0
  const periodAllVisitors = payload?.period?.allVisitors ?? 0
  const periodInternalVisitors = payload?.period?.internalVisitors ?? 0
  const periodConversion = conversionPct(totals.orders, periodShopVisitors)
  const funnel = payload?.period?.funnel || {
    visit: periodShopVisitors,
    product: 0,
    cart: 0,
    checkout: 0,
  }

  const today = payload?.today
  const yesterday = payload?.yesterday
  const setupHint = payload?.setup?.details || internalNote
  const sourceRows = payload?.sources || []
  const sourceShopVisitors = sourceRows.reduce((sum, row) => sum + (row.shopVisitors || 0), 0)

  const markVisitor = async (visitorId: string, note: string) => {
    const id = visitorId.trim()
    if (!id) return
    setSavingInternal(true)
    try {
      const res = await fetch('/api/admin/analytics/internal-visitors', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: id, note }),
      })
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; details?: string; error?: string }
      if (!res.ok || !data?.ok) {
        window.alert(data?.details || data?.error || 'Could not mark this browser as internal.')
        return
      }
      logAdminActivity({
        action: 'traffic_internal_visitor_marked',
        target: id,
        field: 'visitor_id',
        newValue: id,
        description: `Marked traffic visitor ${id.slice(0, 8)} as internal`,
      })
      setPasteId('')
      await loadInternal()
      await load()
    } finally {
      setSavingInternal(false)
    }
  }

  const unmarkVisitor = async (visitorId: string) => {
    setSavingInternal(true)
    try {
      const res = await fetch(
        `/api/admin/analytics/internal-visitors?visitorId=${encodeURIComponent(visitorId)}`,
        { method: 'DELETE', credentials: 'include' }
      )
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; details?: string; error?: string }
      if (!res.ok || !data?.ok) {
        window.alert(data?.details || data?.error || 'Could not remove this internal browser.')
        return
      }
      logAdminActivity({
        action: 'traffic_internal_visitor_unmarked',
        target: visitorId,
        field: 'visitor_id',
        oldValue: visitorId,
        description: `Unmarked traffic visitor ${visitorId.slice(0, 8)} as internal`,
      })
      await loadInternal()
      await load()
    } finally {
      setSavingInternal(false)
    }
  }

  const markThisBrowser = () => {
    let id = ''
    try {
      id = window.localStorage.getItem('selpic_vid') || ''
    } catch {
      id = ''
    }
    if (!id) {
      const host = window.location.hostname.toLowerCase()
      const onLocalAdmin =
        host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.vercel.app')
      window.alert(
        onLocalAdmin
          ? 'This local Admin page cannot read the live shop visitor ID. Open https://www.selpic.com.au, copy localStorage key selpic_vid, then paste it below and click Mark pasted ID.'
          : 'No storefront visitor ID in this browser yet. Open the live shop in this same browser, then return here.'
      )
      return
    }
    void markVisitor(id, 'Marked from Traffic page')
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <AdminPageHeader
        title="Traffic & Conversion"
        icon={<BarChart3 className="h-6 w-6 text-indigo-600" />}
        showBackButton
        backUrl="/admin/dashboard"
        backLabel="Dashboard"
        showHomepageLink={false}
        showLanguageSelector={false}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-600 max-w-2xl">
            Shop visitors exclude internal/operator browsers. Conversion uses shop visitors, not
            raw browser IDs. Period visitors are distinct IDs in the selected range.
          </p>
          <div className="flex items-center gap-2">
            <select
              value={daysBack}
              onChange={(e) => setDaysBack(Number(e.target.value))}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
            >
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <button
              type="button"
              onClick={() => {
                void load()
                void loadInternal()
              }}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {error}
          </div>
        )}

        {setupHint && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {setupHint}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border p-4">
            <div className="flex items-center gap-2 text-gray-500 text-sm mb-1">
              <Users className="w-4 h-4" />
              Today shop visitors
            </div>
            <div className="text-2xl font-bold text-indigo-700">{today ? shopCount(today) : '—'}</div>
            <div className="text-xs text-gray-500 mt-1">
              All browsers: {today?.uniqueVisitors ?? '—'} · Internal: {today?.internalVisitors ?? 0} ·
              Pageviews: {today?.pageviews ?? '—'}
            </div>
          </div>
          <div className="bg-white rounded-xl border p-4">
            <div className="flex items-center gap-2 text-gray-500 text-sm mb-1">
              <Calendar className="w-4 h-4" />
              Yesterday shop visitors
            </div>
            <div className="text-2xl font-bold text-gray-900">
              {yesterday ? shopCount(yesterday) : '—'}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              All browsers: {yesterday?.uniqueVisitors ?? '—'} · Internal:{' '}
              {yesterday?.internalVisitors ?? 0}
            </div>
          </div>
          <div className="bg-white rounded-xl border p-4">
            <div className="flex items-center gap-2 text-gray-500 text-sm mb-1">
              <ShoppingCart className="w-4 h-4" />
              Period orders
            </div>
            <div className="text-2xl font-bold text-emerald-700">{totals.orders}</div>
            <div className="text-xs text-gray-500 mt-1">
              Revenue: ${totals.revenue.toFixed(2)}
              {totals.orders > 0 ? ` · AOV $${(totals.revenue / totals.orders).toFixed(2)}` : ''}
            </div>
          </div>
          <div className="bg-white rounded-xl border p-4">
            <div className="flex items-center gap-2 text-gray-500 text-sm mb-1">
              <TrendingUp className="w-4 h-4" />
              Period conversion
            </div>
            <div className="text-2xl font-bold text-violet-700">{periodConversion}%</div>
            <div className="text-xs text-gray-500 mt-1">
              Orders ÷ shop visitors (period shop UV: {periodShopVisitors}; all browsers:{' '}
              {periodAllVisitors})
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border p-4 md:p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-1">Purchase funnel</h2>
          <p className="text-xs text-gray-500 mb-4">
            Shop visitors only. Product includes Market S, stickers, product pages, and custom
            design.
          </p>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { label: 'Visit', value: funnel.visit, prev: funnel.visit },
              { label: 'Product', value: funnel.product, prev: funnel.visit },
              { label: 'Cart', value: funnel.cart, prev: funnel.product },
              { label: 'Checkout', value: funnel.checkout, prev: funnel.cart },
              { label: 'Orders', value: totals.orders, prev: funnel.checkout },
            ].map((step) => (
              <div key={step.label} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
                <div className="text-xs text-gray-500">{step.label}</div>
                <div className="text-xl font-semibold text-gray-900">{step.value}</div>
                {step.label !== 'Visit' && (
                  <div className="text-xs text-gray-500 mt-1">
                    {funnelRatePct(step.value, step.prev)}% of previous
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-gray-50">
            <h2 className="text-sm font-semibold text-gray-900">Traffic sources</h2>
            <p className="text-xs text-gray-500 mt-1">
              First-touch source for shop visitors in this period. UTM wins over referrer.
              Internal browsers are excluded. Orders are not split by source yet.
            </p>
          </div>
          {sourceRows.length === 0 ? (
            <div className="px-4 py-8 text-sm text-gray-500">No source data yet for this range.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-600 uppercase tracking-wide">
                  <tr>
                    <th className="px-4 py-2">Source</th>
                    <th className="px-4 py-2">Medium</th>
                    <th className="px-4 py-2">Campaign</th>
                    <th className="px-4 py-2">Shop visitors</th>
                    <th className="px-4 py-2">Product</th>
                    <th className="px-4 py-2">Cart</th>
                    <th className="px-4 py-2">Checkout</th>
                    <th className="px-4 py-2">Product rate</th>
                  </tr>
                </thead>
                <tbody>
                  {sourceRows.map((row) => (
                    <tr
                      key={`${row.source}|${row.medium}|${row.campaign}`}
                      className="border-t border-gray-100 hover:bg-gray-50/80"
                    >
                      <td className="px-4 py-2 font-medium text-gray-900">{dash(row.source)}</td>
                      <td className="px-4 py-2 text-gray-700">{dash(row.medium)}</td>
                      <td className="px-4 py-2 text-gray-700">{dash(row.campaign)}</td>
                      <td className="px-4 py-2 text-indigo-700 font-semibold">{row.shopVisitors}</td>
                      <td className="px-4 py-2 text-gray-700">{row.product}</td>
                      <td className="px-4 py-2 text-gray-700">{row.cart}</td>
                      <td className="px-4 py-2 text-gray-700">{row.checkout}</td>
                      <td className="px-4 py-2 text-violet-700">
                        {funnelRatePct(row.product, row.shopVisitors)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="px-4 py-2 text-xs text-gray-500 border-t bg-gray-50">
            Source shop visitors: {sourceShopVisitors}
            {typeof payload?.period?.shopVisitors === 'number'
              ? ` · Period shop visitors: ${payload.period.shopVisitors}`
              : ''}
            . Add UTM tags to ads and profile links, for example
            {' '}
            <code className="bg-gray-100 px-1 rounded">
              ?utm_source=instagram&amp;utm_medium=social&amp;utm_campaign=bio
            </code>
            .
          </p>
        </div>

        <div className="bg-white rounded-xl border p-4 md:p-6 space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">Internal browsers</h2>
          <p className="text-sm text-gray-600">
            Cursor visits are flagged automatically after the SQL setup. Mark your own shop browser
            so test checkouts do not inflate shop visitors or conversion. On local Admin
            (localhost), paste the live shop <code className="bg-gray-100 px-1 rounded">selpic_vid</code>{' '}
            value. This page cannot read that ID from www.selpic.com.au.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={markThisBrowser}
              disabled={savingInternal || !internalReady}
              className="px-3 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Mark this browser as internal
            </button>
            <input
              value={pasteId}
              onChange={(e) => setPasteId(e.target.value)}
              placeholder="Paste visitor ID"
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm min-w-[16rem]"
            />
            <button
              type="button"
              onClick={() => void markVisitor(pasteId, 'Pasted visitor ID')}
              disabled={savingInternal || !internalReady || !pasteId.trim()}
              className="px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50"
            >
              Mark pasted ID
            </button>
          </div>
          {internalVisitors.length === 0 ? (
            <p className="text-sm text-gray-500">No manually marked internal browsers yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100 border rounded-lg">
              {internalVisitors.map((row) => (
                <li key={row.visitorId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <div>
                    <div className="font-mono text-gray-900">{row.visitorId}</div>
                    <div className="text-xs text-gray-500">
                      {row.note || 'Internal browser'}
                      {row.createdBy ? ` · ${row.createdBy}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void unmarkVisitor(row.visitorId)}
                    disabled={savingInternal}
                    className="text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-xl border p-4 md:p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Daily shop visitors vs orders</h2>
          {loading && !payload ? (
            <div className="h-72 flex items-center justify-center text-sm text-gray-500">
              Loading…
            </div>
          ) : chartRows.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-gray-500">
              No traffic data yet for this range.
            </div>
          ) : (
            <SafeResponsiveChart>
              <ComposedChart data={chartRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip />
                <Legend />
                <Bar
                  yAxisId="left"
                  dataKey="shopVisitors"
                  name="Shop visitors"
                  fill="#6366f1"
                  radius={[4, 4, 0, 0]}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="orders"
                  name="Orders"
                  stroke="#059669"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </SafeResponsiveChart>
          )}
        </div>

        <div className="bg-white rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-gray-50">
            <h2 className="text-sm font-semibold text-gray-900">Daily detail</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-600 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-2">Day (Sydney)</th>
                  <th className="px-4 py-2">Shop visitors</th>
                  <th className="px-4 py-2">All browsers</th>
                  <th className="px-4 py-2">Internal</th>
                  <th className="px-4 py-2">Pageviews</th>
                  <th className="px-4 py-2">Orders</th>
                  <th className="px-4 py-2">Revenue</th>
                  <th className="px-4 py-2">Conversion</th>
                </tr>
              </thead>
              <tbody>
                {[...chartRows].reverse().map((row) => (
                  <tr key={row.day} className="border-t border-gray-100 hover:bg-gray-50/80">
                    <td className="px-4 py-2 font-medium text-gray-900">{row.day}</td>
                    <td className="px-4 py-2 text-indigo-700 font-semibold">{row.shopVisitors}</td>
                    <td className="px-4 py-2 text-gray-700">{row.uniqueVisitors}</td>
                    <td className="px-4 py-2 text-amber-700">{row.internalVisitors}</td>
                    <td className="px-4 py-2 text-gray-700">{row.pageviews}</td>
                    <td className="px-4 py-2 text-emerald-700 font-semibold">{row.orders}</td>
                    <td className="px-4 py-2 text-gray-700">${row.revenue.toFixed(2)}</td>
                    <td className="px-4 py-2 text-violet-700">{row.conversionPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <p className="text-xs text-gray-500">
          Shop visitors use an anonymous browser ID (no name/email) after internal browsers are
          removed. Admin routes, bots, localhost, and Vercel preview hosts are excluded. Period
          conversion uses distinct shop visitors in the range, not the sum of daily counts. Traffic
          sources use first-touch UTM or referrer for each shop visitor. Run{' '}
          <code className="bg-gray-100 px-1 rounded">docs/site-pageviews-supabase.sql</code> in
          Supabase before internal exclusion and UTM columns can be stored. Period internal browsers:{' '}
          {periodInternalVisitors}.
        </p>
      </div>
    </div>
  )
}
