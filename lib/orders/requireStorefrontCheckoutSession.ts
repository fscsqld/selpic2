import 'server-only'

import { getSupabaseSessionUser } from '@/lib/supabase/requireSupabaseAdmin'
import { allowRateLimit } from '@/lib/server/simpleRateLimit'
import {
  checkoutClientIp,
  checkoutRequestOriginAllowed,
  isValidCheckoutEmail,
  normalizeCheckoutEmail,
} from '@/lib/orders/storefrontCheckoutIdentity'

function normEmail(s: string) {
  return (s || '').trim().toLowerCase()
}

const GUEST_CHECKOUT_WINDOW_MS = 10 * 60 * 1000
const GUEST_CHECKOUT_MAX = 12

export type StorefrontCheckoutIdentity =
  | { ok: true; kind: 'member'; email: string; userId: string; applyVip: true }
  | { ok: true; kind: 'guest'; email: string; userId: 'guest'; applyVip: false }
  | { ok: false; status: 400 | 401 | 403 | 429; error: string }

/**
 * Storefront checkout APIs: signed-in members keep the existing session bind.
 * Guests may check out with a valid order email. VIP stays member-only.
 */
export async function resolveStorefrontCheckoutIdentity(
  req: Request,
  draftEmail?: string
): Promise<StorefrontCheckoutIdentity> {
  if (!checkoutRequestOriginAllowed(req)) {
    return { ok: false, status: 403, error: 'Checkout could not be started from this page. Please refresh and try again.' }
  }

  const user = await getSupabaseSessionUser()
  if (user?.email) {
    return { ok: true, kind: 'member', email: normEmail(user.email), userId: user.id, applyVip: true }
  }

  const ip = checkoutClientIp(req)
  if (!allowRateLimit(`guest-checkout:${ip}`, GUEST_CHECKOUT_MAX, GUEST_CHECKOUT_WINDOW_MS)) {
    return { ok: false, status: 429, error: 'Too many checkout attempts. Please wait a moment and try again.' }
  }

  const email = normalizeCheckoutEmail(draftEmail)
  if (!isValidCheckoutEmail(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' }
  }

  return { ok: true, kind: 'guest', email, userId: 'guest', applyVip: false }
}

/**
 * Member-only helper kept for any caller that still requires a signed-in session.
 */
export async function requireStorefrontCheckoutSession(): Promise<
  | { ok: true; email: string; userId: string }
  | { ok: false; status: 401; error: string }
> {
  const user = await getSupabaseSessionUser()
  if (!user?.email) {
    return { ok: false, status: 401, error: 'Please sign in to complete checkout.' }
  }
  return { ok: true, email: normEmail(user.email), userId: user.id }
}
