import { NextResponse } from 'next/server'

import { listInternalVisitorIds } from '@/lib/analytics/internalVisitorsStore'
import { toSydneyDay, listSydneyDaysInclusive } from '@/lib/analytics/sydney-day'
import { buildTrafficMetrics, type TrafficPageviewRow } from '@/lib/analytics/trafficMetrics'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import {
  adminPermissionDeniedOkEnvelope,
  requireAdminPermission,
} from '@/lib/supabase/requireAdminPermission'

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function defaultRange(daysBack: number): { from: string; to: string } {
  const to = toSydneyDay(new Date())
  const todayNoon = new Date(`${to}T12:00:00.000Z`)
  const fromNoon = new Date(todayNoon.getTime() - (Math.max(1, daysBack) - 1) * 24 * 60 * 60 * 1000)
  const from = toSydneyDay(fromNoon) || to
  return { from, to }
}

function missingColumn(message: string): boolean {
  const msg = message.toLowerCase()
  return msg.includes('is_internal') || msg.includes('schema cache') || msg.includes('does not exist')
}

export async function GET(req: Request) {
  const gate = await requireAdminPermission('traffic:read')
  const denied = adminPermissionDeniedOkEnvelope(gate)
  if (denied) return denied

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
  }

  const url = new URL(req.url)
  const daysParam = Number(url.searchParams.get('days') || 30)
  const daysBack = Math.min(90, Math.max(1, Number.isFinite(daysParam) ? daysParam : 30))

  let from = (url.searchParams.get('from') || '').trim()
  let to = (url.searchParams.get('to') || '').trim()
  if (!DAY_RE.test(from) || !DAY_RE.test(to)) {
    const range = defaultRange(daysBack)
    from = range.from
    to = range.to
  }
  if (from > to) {
    return NextResponse.json({ ok: false, error: 'INVALID_RANGE' }, { status: 400 })
  }

  try {
    const admin = getSupabaseAdmin()
    let columnReady = true
    const withInternal = await admin
      .from('site_pageviews')
      .select('day,visitor_id,path,is_internal')
      .gte('day', from)
      .lte('day', to)
      .limit(50_000)

    let rows: TrafficPageviewRow[] = Array.isArray(withInternal.data)
      ? (withInternal.data as TrafficPageviewRow[])
      : []
    let queryError = withInternal.error

    if (queryError && missingColumn(queryError.message || '')) {
      columnReady = false
      const withoutInternal = await admin
        .from('site_pageviews')
        .select('day,visitor_id,path')
        .gte('day', from)
        .lte('day', to)
        .limit(50_000)
      queryError = withoutInternal.error
      rows = Array.isArray(withoutInternal.data)
        ? (withoutInternal.data as TrafficPageviewRow[])
        : []
    }

    if (queryError) {
      const msg = queryError.message || ''
      if (msg.includes('does not exist') || msg.includes('schema cache')) {
        return NextResponse.json(
          {
            ok: false,
            error: 'TABLE_MISSING',
            details: 'Run docs/site-pageviews-supabase.sql in the Supabase SQL editor.',
          },
          { status: 503 }
        )
      }
      return NextResponse.json(
        { ok: false, error: 'SUPABASE_QUERY_FAILED', details: msg },
        { status: 500 }
      )
    }

    const internal = await listInternalVisitorIds()
    const days = listSydneyDaysInclusive(from, to)
    const metrics = buildTrafficMetrics(rows, days, internal.ids)

    const today = toSydneyDay(new Date())
    const todayRow = metrics.daily.find((d) => d.day === today)
    const yesterdayDate = new Date(`${today}T12:00:00.000Z`)
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1)
    const yesterday = toSydneyDay(yesterdayDate)
    const yesterdayRow = metrics.daily.find((d) => d.day === yesterday)

    const emptyDay = (day: string) => ({
      day,
      pageviews: 0,
      uniqueVisitors: 0,
      shopVisitors: 0,
      internalVisitors: 0,
    })

    return NextResponse.json({
      ok: true,
      timezone: 'Australia/Sydney',
      from,
      to,
      today: todayRow || emptyDay(today),
      yesterday: yesterdayRow || emptyDay(yesterday),
      daily: metrics.daily,
      period: metrics.period,
      setup: {
        internalTableReady: internal.tableReady,
        internalColumnReady: columnReady,
        details:
          internal.tableReady && columnReady
            ? undefined
            : 'Run docs/site-pageviews-supabase.sql in the Supabase SQL editor to enable internal visitor exclusion.',
      },
    })
  } catch (e) {
    console.error('[admin/analytics/traffic]', e)
    return NextResponse.json({ ok: false, error: 'UNKNOWN' }, { status: 500 })
  }
}
