import { NextResponse } from 'next/server'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { allowRateLimit } from '@/lib/server/simpleRateLimit'
import { SAFE_API_ERROR_MESSAGE, logAndSafeMessage } from '@/lib/api/safeError'
import { normalizeLedgerOrder } from '@/lib/orders/stripePaidOrder'
import {
  checkoutClientIp,
  checkoutRequestOriginAllowed,
  isValidCheckoutEmail,
  normalizeCheckoutEmail,
} from '@/lib/orders/storefrontCheckoutIdentity'
import { isValidAuPhone, toAuLocalDigits } from '@/lib/phone'
import type { OrderRecord } from '@/lib/store'
import { toCustomerStorefrontOrder } from '@/lib/orders/customerOrderPayload'

const LOOKUP_WINDOW_MS = 10 * 60 * 1000
const LOOKUP_MAX = 10
const LOOKUP_MISS = 'No matching order found. Check the order number and email or phone.'

function phonesMatch(a?: string, b?: string): boolean {
  const left = toAuLocalDigits(a)
  const right = toAuLocalDigits(b)
  return Boolean(left && right && left === right)
}

export async function POST(req: Request) {
  if (!checkoutRequestOriginAllowed(req)) {
    return NextResponse.json({ error: LOOKUP_MISS }, { status: 403 })
  }

  const ip = checkoutClientIp(req)
  if (!allowRateLimit(`order-lookup:${ip}`, LOOKUP_MAX, LOOKUP_WINDOW_MS)) {
    return NextResponse.json(
      { error: 'Too many lookup attempts. Please wait a moment and try again.' },
      { status: 429 }
    )
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Order lookup is temporarily unavailable.' }, { status: 503 })
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      orderId?: string
      email?: string
      phone?: string
    }
    const orderId = String(body.orderId || '').trim()
    const email = normalizeCheckoutEmail(body.email)
    const phone = String(body.phone || '').trim()

    if (!orderId) {
      return NextResponse.json({ error: LOOKUP_MISS }, { status: 400 })
    }
    if (!email && !phone) {
      return NextResponse.json({ error: LOOKUP_MISS }, { status: 400 })
    }
    if (email && !isValidCheckoutEmail(email)) {
      return NextResponse.json({ error: LOOKUP_MISS }, { status: 400 })
    }
    if (phone && !isValidAuPhone(phone) && toAuLocalDigits(phone).length < 8) {
      return NextResponse.json({ error: LOOKUP_MISS }, { status: 400 })
    }

    const sb = getSupabaseAdmin()
    const { data, error } = await sb.from('orders').select('payload').eq('id', orderId).maybeSingle()
    if (error) {
      logAndSafeMessage('orders/lookup', error)
      return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
    }

    const order = data?.payload ? normalizeLedgerOrder(data.payload as OrderRecord) : null
    const emailMatch = email ? normalizeCheckoutEmail(order?.customer?.email) === email : false
    const phoneMatch = phone ? phonesMatch(order?.customer?.phone, phone) : false
    if (!order || !(emailMatch || phoneMatch)) {
      return NextResponse.json({ error: LOOKUP_MISS }, { status: 404 })
    }

    return NextResponse.json({ order: toCustomerStorefrontOrder(order) })
  } catch (e) {
    logAndSafeMessage('orders/lookup POST', e)
    return NextResponse.json({ error: SAFE_API_ERROR_MESSAGE }, { status: 500 })
  }
}
