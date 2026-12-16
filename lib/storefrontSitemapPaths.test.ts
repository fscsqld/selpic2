import { describe, expect, it } from 'vitest'
import { buildStorefrontSitemapListingPaths } from './storefrontSitemapPaths'

describe('buildStorefrontSitemapListingPaths', () => {
  it('uses live fallback collections when CMS is empty', () => {
    const paths = buildStorefrontSitemapListingPaths({}).map((p) => p.path)
    expect(paths).toContain('/stickers/basic')
    expect(paths).toContain('/stickers/mixed-labels')
    expect(paths).toContain('/stickers/stationery')
    expect(paths).not.toContain('/stickers/kids')
    expect(paths).not.toContain('/stickers/office')
    expect(paths).not.toContain('/stickers/set')
    expect(paths).not.toContain('/stamp')
    expect(paths).not.toContain('/phone-cases')
  })

  it('includes only active CMS sticker collections and reactivated hubs', () => {
    const paths = buildStorefrontSitemapListingPaths({
      subcategoryItems: [
        { category: 'stickers', title: 'Basic', linkUrl: '/stickers/basic', isActive: true },
        { category: 'stickers', title: 'kids', linkUrl: '/stickers/kids', isActive: false },
        { category: 'stickers', title: 'Mixed Labels', linkUrl: 'stickers/Mixed Labels', isActive: true },
        { category: 'hot-goods', title: 'Single Item', linkUrl: '/hot-goods', isActive: true },
      ],
      categoryItems: [
        { title: 'Stamps', linkUrl: '/stamp', isActive: false },
        { title: 'Phone Cases', linkUrl: '/phone-cases', isActive: true },
      ],
    }).map((p) => p.path)

    expect(paths).toContain('/stickers/basic')
    expect(paths).toContain('/stickers/mixed-labels')
    expect(paths).not.toContain('/stickers/kids')
    expect(paths).not.toContain('/stamp')
    expect(paths).toContain('/phone-cases')
    expect(paths).toContain('/hot-goods')
  })
})
