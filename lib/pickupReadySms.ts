import type { OrderRecord } from '@/lib/store'
import { resolveOrderCustomerGreetingName } from '@/lib/formatCustomerDisplayName'
import { STORE_HOURS_SHORT, STORE_PICKUP_COLLECTION_LINE } from '@/lib/storeBusinessHours'
import { COMPANY_CONTACT } from '@/lib/companyLegal'

/** Short Click & Collect SMS for the admin to send from their phone. */
export function buildPickupReadySms(order: Pick<OrderRecord, 'id' | 'customer'>): string {
  const name = resolveOrderCustomerGreetingName(order.customer)
  const address = COMPANY_CONTACT.address
  return [
    `Hi ${name}, your Selpic order ${order.id} is ready for Click & Collect.`,
    STORE_PICKUP_COLLECTION_LINE,
    `Store: ${address}. Hours: ${STORE_HOURS_SHORT}.`,
    'Please reply with the date and time you plan to collect.',
    'Bring your order number and a valid ID.',
  ].join(' ')
}
