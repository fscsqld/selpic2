import { describe, expect, it } from 'vitest'
import {
  FOOTER_HELP_LINK_SLOTS,
  FOOTER_QUICK_LINK_SLOTS,
  normalizeCustomDesignFooterLabel,
  prepareStorefrontFooterHelpLinks,
  prepareStorefrontFooterQuickLinks,
  resolveFooterQuickEditLabel,
  resolveFooterQuickEditUrl,
} from './storefrontFooterLinks'

describe('storefront footer links', () => {
  it('keeps footer Custom Design labels short even if CMS still says Studio', () => {
    expect(normalizeCustomDesignFooterLabel('/custom-design', 'Customize')).toBe(
      'Custom Design'
    )
    expect(normalizeCustomDesignFooterLabel('/custom-design', 'Custom Design Studio')).toBe(
      'Custom Design'
    )
    expect(
      prepareStorefrontFooterQuickLinks([
        { label: 'Stickers', url: '/stickers' },
        { label: 'Customize', url: '/custom-design' },
      ])
    ).toEqual([
      { label: 'Stickers', url: '/stickers' },
      { label: 'Custom Design', url: '/custom-design' },
    ])
  })

  it('does not rewrite a custom footer label the owner typed', () => {
    expect(normalizeCustomDesignFooterLabel('/custom-design', 'Name Studio')).toBe(
      'Name Studio'
    )
    expect(normalizeCustomDesignFooterLabel('/stickers', 'Customize')).toBe('Customize')
  })

  it('adds Benefits to help links and still hides Promo Codes and Fundraising', () => {
    expect(
      prepareStorefrontFooterHelpLinks([
        { label: 'Help Centre', url: '/help' },
        { label: 'Benefits & Promo Codes', url: '/benefits' },
        { label: 'Promo Codes', url: '/promo-codes' },
        { label: 'Fundraising', url: '/fundraising' },
      ])
    ).toEqual([
      { label: 'Help Centre', url: '/help' },
      { label: 'Benefits', url: '/benefits' },
    ])
  })

  it('does not duplicate Benefits when the CMS already lists it', () => {
    const links = prepareStorefrontFooterHelpLinks([
      { label: 'Help Centre', url: '/help' },
      { label: 'Benefits', url: '/benefits' },
    ])
    expect(links.filter((link) => link.url === '/benefits')).toHaveLength(1)
  })

  it('uses homepage footer defaults when CMS rows are missing', () => {
    expect(FOOTER_QUICK_LINK_SLOTS.map((slot) => `${slot.label}|${slot.url}`)).toEqual([
      'Market S|/hot-goods',
      'Stickers|/stickers',
      'Custom Design|/custom-design',
      'Contact|/contact',
      '|',
    ])
    expect(FOOTER_HELP_LINK_SLOTS.map((slot) => `${slot.label}|${slot.url}`)).toEqual([
      'Help Centre|/help',
      'About Us|/about',
      'Privacy Policy|/privacy',
      'Terms and Conditions|/terms',
      'Refund Policy|/refund',
      'Benefits|/benefits',
    ])
  })

  it('shows Admin Quick Edit values that match the homepage footer', () => {
    const cms = [
      {
        section: 'footer',
        title: 'Quick Links Item 3 Label',
        content: 'Customize',
      },
      {
        section: 'footer',
        title: 'Quick Links Item 3 URL',
        linkUrl: '/custom-design',
      },
      {
        section: 'footer',
        title: 'Help Links Item 1 Label',
        content: 'Help Centre',
      },
    ]

    expect(
      resolveFooterQuickEditLabel(cms, 'Quick Links Item 3', 'Custom Design', '/custom-design')
    ).toBe('Custom Design')
    expect(resolveFooterQuickEditUrl(cms, 'Quick Links Item 3', '/custom-design')).toBe(
      '/custom-design'
    )
    expect(resolveFooterQuickEditLabel(cms, 'Help Links Item 2', 'About Us', '/about')).toBe(
      'About Us'
    )
    expect(resolveFooterQuickEditUrl(cms, 'Help Links Item 2', '/about')).toBe('/about')
    expect(resolveFooterQuickEditLabel(cms, 'Help Links Item 3', 'Privacy Policy', '/privacy')).toBe(
      'Privacy Policy'
    )
    expect(resolveFooterQuickEditUrl(cms, 'Help Links Item 3', '/privacy')).toBe('/privacy')
    expect(resolveFooterQuickEditLabel(cms, 'Help Links Item 6', 'Benefits', '/benefits')).toBe(
      'Benefits'
    )
  })
})
