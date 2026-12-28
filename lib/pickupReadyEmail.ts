import { COMPANY_CONTACT } from '@/lib/companyLegal'
import { STORE_PICKUP_COLLECTION_LINE } from '@/lib/storeBusinessHours'

function escHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Pickup email body. Hours stay in the collection line only, so the schedule is not repeated. */
export function buildPickupReadyCollectionEmailHtml(orderId: string, serviceName: string): string {
  const safeOrderId = escHtml(orderId)
  const safeService = escHtml(serviceName || 'Standard Letter')
  return `
  <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:640px">
    <h1 style="font-size:20px">Order Ready for Collection</h1>
    <p>Your order <strong>${safeOrderId}</strong> is ready for Click &amp; Collect.</p>
    <p><strong>Service:</strong> ${safeService}</p>
    <p>${escHtml(STORE_PICKUP_COLLECTION_LINE)}</p>
    <p><strong>Store:</strong> ${escHtml(COMPANY_CONTACT.address)}</p>
    <p>Please bring your order number and a valid ID.</p>
  </div>`
}
