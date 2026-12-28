import type { OrderRecord } from '@/lib/store'
import { resolveOrderCustomerGreetingName } from '@/lib/formatCustomerDisplayName'
import { COMPANY_CONTACT } from '@/lib/companyLegal'

/** ASCII hours keep the pickup SMS in the standard GSM character set. */
const PICKUP_SMS_HOURS = 'Mon-Fri 9am-3pm, Sat-Sun closed'

/** Domestic pickup SMS does not need the country suffix. Keep the stored company address unchanged. */
export function pickupSmsStreetAddress(address: string = COMPANY_CONTACT.address): string {
  const trimmed = String(address || '').trim()
  const withoutCountry = trimmed.replace(/,\s*Australia\s*$/i, '').trim()
  return withoutCountry || trimmed
}

/** Short Click & Collect SMS for the admin to send from their phone. */
export function buildPickupReadySms(order: Pick<OrderRecord, 'id' | 'customer'>): string {
  const name = resolveOrderCustomerGreetingName(order.customer)
  return `Hi ${name}, order ${order.id} is ready to collect at ${pickupSmsStreetAddress()}. ${PICKUP_SMS_HOURS}. Reply with pickup date and time. SELPIC`
}
