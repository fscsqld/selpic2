import { describe, expect, it } from 'vitest'
import { COMPANY_CONTACT } from '@/lib/companyLegal'
import { buildPickupReadySms, pickupSmsStreetAddress } from './pickupReadySms'

function gsmSegmentCount(text: string): number {
  const unicode = [...text].some((ch) => ch.charCodeAt(0) > 127)
  if (!unicode) return text.length <= 160 ? 1 : Math.ceil(text.length / 153)
  return text.length <= 70 ? 1 : Math.ceil(text.length / 67)
}

describe('buildPickupReadySms', () => {
  it('keeps pickup essentials, drops the country and ID reminder, and ends with SELPIC', () => {
    const sms = buildPickupReadySms({
      id: 'ORD-pickup',
      customer: { name: 'Alex Guest', email: 'guest@example.com', phone: '0412345678' },
    })
    expect(sms).toContain('ORD-pickup')
    expect(sms).toContain('ready to collect')
    expect(sms).toContain('7 Harvest St, Mansfield QLD 4122')
    expect(sms).not.toContain('Australia')
    expect(sms).not.toContain(COMPANY_CONTACT.address)
    expect(sms).toContain('Mon-Fri 9am-3pm')
    expect(sms).toContain('Sat-Sun closed')
    expect(sms).toContain('Reply with pickup date and time')
    expect(sms).not.toContain('Bring order number and ID')
    expect(sms).not.toContain('Hours:')
    expect(sms.endsWith('SELPIC')).toBe(true)
    expect(sms.split('9am-3pm')).toHaveLength(2)
    expect(sms).not.toMatch(/[–—]/)
    expect(gsmSegmentCount(sms)).toBeLessThanOrEqual(2)
  })

  it('falls back to Customer when the order has no name or email', () => {
    const sms = buildPickupReadySms({
      id: 'ORD-noname',
      customer: { name: '', email: '', phone: '' },
    })
    expect(sms.startsWith('Hi Customer,')).toBe(true)
    expect(sms).toContain('ORD-noname')
    expect(sms.endsWith('SELPIC')).toBe(true)
    expect(gsmSegmentCount(sms)).toBeLessThanOrEqual(2)
  })

  it('keeps a store address that does not end with Australia', () => {
    expect(pickupSmsStreetAddress('7 Harvest St, Mansfield QLD 4122')).toBe(
      '7 Harvest St, Mansfield QLD 4122'
    )
    expect(pickupSmsStreetAddress('')).toBe('')
  })
})
