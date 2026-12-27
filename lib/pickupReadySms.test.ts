import { describe, expect, it } from 'vitest'
import { buildPickupReadySms } from './pickupReadySms'

describe('buildPickupReadySms', () => {
  it('asks the customer to reply with pickup date and time', () => {
    const sms = buildPickupReadySms({
      id: 'ORD-pickup',
      customer: { name: 'Alex Guest', email: 'guest@example.com', phone: '0412345678' },
    })
    expect(sms).toContain('ORD-pickup')
    expect(sms).toContain('ready for Click & Collect')
    expect(sms).toContain('Mon–Fri 9am–3pm')
    expect(sms).toContain('reply with the date and time you plan to collect')
  })
})
