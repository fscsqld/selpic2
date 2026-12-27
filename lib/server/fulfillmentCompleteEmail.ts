import 'server-only'

import type { OrderRecord } from '@/lib/store'
import { sendEmailViaResendServer } from '@/lib/email/resendServer'
import { shouldSendCustomerOrderEmail } from '@/lib/orders/customerOrderEmailPolicy'
import { findAuthUserIdByEmail } from '@/lib/supabase/adminEmailRegistryServer'
import {
  buildFulfillmentCompleteEmailHtml,
  buildFulfillmentCompleteEmailSubject,
  type FulfillmentCompleteAudience,
} from '@/lib/fulfillmentCompleteEmail'
import type { FulfillmentCompleteKind } from '@/lib/orders/fulfillmentCompleteEligibility'

export type FulfillmentCompleteSendResult =
  | { ok: true; sentAt: string; audience: FulfillmentCompleteAudience }
  | { ok: false; error: 'INVALID_RECIPIENT' | 'SEND_FAILED' | 'MARKETPLACE_CHANNEL' }

export async function resolveFulfillmentCompleteAudience(
  email: string
): Promise<FulfillmentCompleteAudience> {
  const normalized = email.trim().toLowerCase()
  if (!normalized) return 'guest'
  try {
    const userId = await findAuthUserIdByEmail(normalized)
    return userId ? 'member' : 'guest'
  } catch (error) {
    console.warn(
      '[fulfillmentCompleteEmail] member lookup failed; using guest copy:',
      error instanceof Error ? error.message : error
    )
    return 'guest'
  }
}

export async function sendFulfillmentCompleteEmailForOrder(
  order: OrderRecord,
  kind: FulfillmentCompleteKind
): Promise<FulfillmentCompleteSendResult> {
  if (!shouldSendCustomerOrderEmail(order)) {
    return { ok: false, error: 'MARKETPLACE_CHANNEL' }
  }

  const to = String(order.customer?.email || '').trim()
  if (!to || !to.includes('@')) return { ok: false, error: 'INVALID_RECIPIENT' }

  const audience = await resolveFulfillmentCompleteAudience(to)
  const result = await sendEmailViaResendServer({
    to,
    subject: buildFulfillmentCompleteEmailSubject(order.id, kind, order),
    html: buildFulfillmentCompleteEmailHtml(order, kind, audience),
  })
  if (!result.ok) {
    console.error('[fulfillmentCompleteEmail]', result.logMessage)
    return { ok: false, error: 'SEND_FAILED' }
  }
  return { ok: true, sentAt: new Date().toISOString(), audience }
}
