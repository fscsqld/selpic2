import { describe, expect, it } from 'vitest'
import { translations } from './translations'

const unconditionalRefund = /refund you in full|100%\s*refund|전액 환불/i

describe('contact refund copy', () => {
  it('keeps English Contact satisfaction copy aligned with Refund Policy', () => {
    const copy = translations.en.admin.products.satisfaction
    expect(copy.title).not.toMatch(unconditionalRefund)
    expect(copy.subtitle).not.toMatch(unconditionalRefund)
    expect(copy.title).toMatch(/Refund Policy/i)
    expect(copy.subtitle).toMatch(/Australian Consumer Law/)
    expect(copy.subtitle).toMatch(/change of mind/i)
    expect(copy.subtitle).toMatch(/Market S/i)
  })

  it('keeps Korean Contact satisfaction copy aligned with Refund Policy', () => {
    const copy = translations.ko.products.satisfaction
    expect(copy.title).not.toMatch(unconditionalRefund)
    expect(copy.subtitle).not.toMatch(unconditionalRefund)
    expect(copy.title).toMatch(/Refund Policy/)
    expect(copy.subtitle).toMatch(/Australian Consumer Law/)
    expect(copy.subtitle).toMatch(/변심/)
    expect(copy.subtitle).toMatch(/Market S/)
  })

  it('does not leave unused feature-card strings promising a full refund', () => {
    expect(translations.en.home.features.satisfaction.description).not.toMatch(unconditionalRefund)
    expect(translations.ko.home.features.satisfaction.description).not.toMatch(unconditionalRefund)
    expect(translations.en.home.features.satisfaction.description).toMatch(/Refund Policy/)
    expect(translations.ko.home.features.satisfaction.description).toMatch(/Refund Policy/)
  })
})
