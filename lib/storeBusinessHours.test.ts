import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PICKUP_BUSINESS_HOURS,
  STORE_HOURS_SHORT,
  formatPickupBusinessHours,
  migrateLegacyContactHoursContentItems,
  migrateLegacyPickupBusinessHours,
  migrateLegacyPickupShippingOptions,
} from './storeBusinessHours'

describe('store business hours', () => {
  it('matches the public Google listing: weekdays 9am-3pm, weekend closed', () => {
    expect(STORE_HOURS_SHORT).toBe('Mon–Fri 9am–3pm')
    expect(DEFAULT_PICKUP_BUSINESS_HOURS.monday).toEqual({
      open: '09:00',
      close: '15:00',
      closed: false,
    })
    expect(DEFAULT_PICKUP_BUSINESS_HOURS.saturday.closed).toBe(true)
    expect(DEFAULT_PICKUP_BUSINESS_HOURS.sunday.closed).toBe(true)
  })

  it('formats pickup hours for collection emails', () => {
    const text = formatPickupBusinessHours(DEFAULT_PICKUP_BUSINESS_HOURS)
    expect(text).toContain('Monday: 9:00 AM - 3:00 PM')
    expect(text).toContain('Friday: 9:00 AM - 3:00 PM')
    expect(text).toContain('Saturday: Closed')
    expect(text).toContain('Sunday: Closed')
    expect(text).not.toContain('5:00 PM')
  })

  it('migrates the old 9-5 / Saturday 9-1 pickup hours', () => {
    const migrated = migrateLegacyPickupBusinessHours({
      monday: { open: '09:00', close: '17:00', closed: false },
      tuesday: { open: '09:00', close: '17:00', closed: false },
      wednesday: { open: '09:00', close: '17:00', closed: false },
      thursday: { open: '09:00', close: '17:00', closed: false },
      friday: { open: '09:00', close: '17:00', closed: false },
      saturday: { open: '09:00', close: '13:00', closed: false },
      sunday: { closed: true },
    })
    expect(migrated.monday.close).toBe('15:00')
    expect(migrated.saturday.closed).toBe(true)
  })

  it('migrates old 10am-5pm Contact Hours to the Google listing', () => {
    const hours = migrateLegacyContactHoursContentItems([
      {
        section: 'refund',
        title: 'Contact Hours',
        content: 'Customer Service Hours: Mon–Fri 10am–5pm (Closed on weekends/public holidays)',
      },
    ])
    expect(hours[0].content).toBe('Customer Service Hours: Mon–Fri 9am–3pm (Sat–Sun closed)')
  })

  it('migrates Click & Collect delivery copy', () => {
    const options = migrateLegacyPickupShippingOptions([
      {
        id: 'local-pickup',
        type: 'pickup',
        description: 'Order online and collect from our Mansfield store. We will notify you when it is ready.',
        deliveryTime: 'During store business hours',
      },
    ])
    expect(options[0].deliveryTime).toBe('Mon–Fri 9am–3pm')
  })
})
