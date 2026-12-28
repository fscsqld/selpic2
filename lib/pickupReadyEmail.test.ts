import { describe, expect, it } from 'vitest'
import { STORE_PICKUP_COLLECTION_LINE } from '@/lib/storeBusinessHours'
import { COMPANY_CONTACT } from '@/lib/companyLegal'
import { buildPickupReadyCollectionEmailHtml } from './pickupReadyEmail'

describe('pickup ready collection email', () => {
  it('states collection hours once and keeps the store address', () => {
    const html = buildPickupReadyCollectionEmailHtml('ORD-pickup', 'Click & Collect (Mansfield)')
    expect(html).toContain('Order Ready for Collection')
    expect(html).toContain('ORD-pickup')
    expect(html).toContain('Click &amp; Collect (Mansfield)')
    expect(html).toContain(STORE_PICKUP_COLLECTION_LINE)
    expect(html).toContain(COMPANY_CONTACT.address)
    expect(html).toContain('Please bring your order number and a valid ID.')
    expect(html).not.toContain('<strong>Hours:</strong>')
    expect(html.split('Mon–Fri 9am–3pm')).toHaveLength(2)
    expect(html.split('Sat–Sun closed')).toHaveLength(2)
  })
})
