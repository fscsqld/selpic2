import { NextResponse } from 'next/server'

import { isGameLevel5PromoCode, normalizeGamePromoCode } from '@/lib/gamePromoCheckout'
import { readRegisteredGamePromo } from '@/lib/server/readRegisteredGamePromo'

const RATE_WINDOW_MS = 60 * 60 * 1000
const RATE_MAX = 60

type RateEntry = { count: number; windowStart: number }
const rateByIp = new Map<string, RateEntry>()

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return '0.0.0.0'
}

function allowRate(ip: string): boolean {
  const now = Date.now()
  const e = rateByIp.get(ip)
  if (!e) {
    rateByIp.set(ip, { count: 1, windowStart: now })
    return true
  }
  if (now - e.windowStart > RATE_WINDOW_MS) {
    rateByIp.set(ip, { count: 1, windowStart: now })
    return true
  }
  if (e.count >= RATE_MAX) return false
  e.count += 1
  return true
}

export async function GET(req: Request) {
  try {
    const ip = getClientIp(req)
    if (!allowRate(ip)) {
      return NextResponse.json({ ok: false, error: 'RATE_LIMIT' }, { status: 429 })
    }

    const url = new URL(req.url)
    const code = normalizeGamePromoCode(url.searchParams.get('code'))
    if (!isGameLevel5PromoCode(code)) {
      return NextResponse.json({ ok: false, error: 'Promo code not found' }, { status: 404 })
    }

    const promo = await readRegisteredGamePromo(code)
    if (!promo) {
      return NextResponse.json({ ok: false, error: 'Promo code not found' }, { status: 404 })
    }

    return NextResponse.json({
      ok: true,
      promo: {
        id: promo.id,
        code: promo.code,
        description: promo.description,
        discountType: promo.discountType,
        discountValue: promo.discountValue,
        maxDiscountAmount: promo.maxDiscountAmount,
        startDate: promo.startDate,
        endDate: promo.endDate,
        userUsageLimit: promo.userUsageLimit,
        isActive: promo.isActive,
        allowVIPStacking: promo.allowVIPStacking,
      },
    })
  } catch (e) {
    console.error('[game/promo-lookup]', e)
    return NextResponse.json({ ok: false, error: 'Promo code not found' }, { status: 500 })
  }
}
