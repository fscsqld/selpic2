import { NextResponse } from 'next/server'

import {
  listInternalVisitorIds,
  markInternalVisitor,
  unmarkInternalVisitor,
} from '@/lib/analytics/internalVisitorsStore'
import { TRAFFIC_VISITOR_RE } from '@/lib/analytics/trafficMetrics'
import {
  adminPermissionDeniedOkEnvelope,
  requireAdminPermission,
} from '@/lib/supabase/requireAdminPermission'

export async function GET() {
  const gate = await requireAdminPermission('traffic:read')
  const denied = adminPermissionDeniedOkEnvelope(gate)
  if (denied) return denied

  try {
    const listed = await listInternalVisitorIds()
    return NextResponse.json({
      ok: true,
      tableReady: listed.tableReady,
      visitors: listed.records,
      details: listed.tableReady
        ? undefined
        : 'Run docs/site-pageviews-supabase.sql in the Supabase SQL editor.',
    })
  } catch (e) {
    console.error('[admin/analytics/internal-visitors GET]', e)
    return NextResponse.json({ ok: false, error: 'UNKNOWN' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const gate = await requireAdminPermission('traffic:read')
  const denied = adminPermissionDeniedOkEnvelope(gate)
  if (denied) return denied

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'INVALID_JSON' }, { status: 400 })
  }

  const visitorId =
    typeof body === 'object' && body !== null && 'visitorId' in body
      ? String((body as { visitorId?: unknown }).visitorId || '').trim()
      : ''
  const note =
    typeof body === 'object' && body !== null && 'note' in body
      ? String((body as { note?: unknown }).note || '')
      : ''

  if (!TRAFFIC_VISITOR_RE.test(visitorId)) {
    return NextResponse.json({ ok: false, error: 'INVALID_VISITOR' }, { status: 400 })
  }

  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }
  const createdBy =
    typeof gate.user.email === 'string' && gate.user.email
      ? gate.user.email
      : typeof gate.user.id === 'string'
        ? gate.user.id
        : 'admin'

  const saved = await markInternalVisitor({ visitorId, note, createdBy })
  if (!saved.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: saved.error,
        details:
          saved.error === 'TABLE_MISSING'
            ? 'Run docs/site-pageviews-supabase.sql in the Supabase SQL editor.'
            : undefined,
      },
      { status: saved.status }
    )
  }

  return NextResponse.json({ ok: true, visitorId })
}

export async function DELETE(req: Request) {
  const gate = await requireAdminPermission('traffic:read')
  const denied = adminPermissionDeniedOkEnvelope(gate)
  if (denied) return denied

  const url = new URL(req.url)
  let visitorId = (url.searchParams.get('visitorId') || '').trim()
  if (!visitorId) {
    try {
      const body = (await req.json()) as { visitorId?: unknown }
      visitorId = String(body?.visitorId || '').trim()
    } catch {
      visitorId = ''
    }
  }

  const removed = await unmarkInternalVisitor(visitorId)
  if (!removed.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: removed.error,
        details:
          removed.error === 'TABLE_MISSING'
            ? 'Run docs/site-pageviews-supabase.sql in the Supabase SQL editor.'
            : undefined,
      },
      { status: removed.status }
    )
  }

  return NextResponse.json({ ok: true, visitorId })
}
