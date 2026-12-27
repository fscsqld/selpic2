/** How long a checkout-email claim blocks a second automatic sender. */
export const STRIPE_CHECKOUT_EMAIL_CLAIM_MS = 120_000

export type StripeCheckoutEmailOrder = {
  platformSource?: string | null
  emailConfirmation?: { sent?: boolean } | null
  receiptEmail?: { sent?: boolean } | null
  checkoutEmailClaimedAt?: string | null
}

export function stripeCheckoutConfirmationSent(order: StripeCheckoutEmailOrder): boolean {
  return Boolean(order.emailConfirmation?.sent)
}

export function stripeCheckoutReceiptSent(order: StripeCheckoutEmailOrder): boolean {
  return Boolean(order.receiptEmail?.sent)
}

/** Automatic confirmation + receipt already recorded on the ledger. */
export function stripeCheckoutEmailsComplete(order: StripeCheckoutEmailOrder): boolean {
  return stripeCheckoutConfirmationSent(order) && stripeCheckoutReceiptSent(order)
}

export function stripeCheckoutEmailClaimIsFresh(
  order: StripeCheckoutEmailOrder,
  nowMs = Date.now()
): boolean {
  const claimedAt = Date.parse(String(order.checkoutEmailClaimedAt || ''))
  if (!Number.isFinite(claimedAt)) return false
  return nowMs - claimedAt < STRIPE_CHECKOUT_EMAIL_CLAIM_MS
}

/**
 * Automatic Stripe customer mail (webhook / complete /success):
 * skip when both messages are already sent, or another sender claimed recently.
 * Admin resend uses a different path and is not gated here.
 */
export function stripeCheckoutEmailAutoSendSkipReason(
  order: StripeCheckoutEmailOrder,
  nowMs = Date.now()
): 'complete' | 'claimed' | null {
  if (stripeCheckoutEmailsComplete(order)) return 'complete'
  if (stripeCheckoutEmailClaimIsFresh(order, nowMs)) return 'claimed'
  return null
}
