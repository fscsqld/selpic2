import { describe, expect, it } from 'vitest'
import {
  resolveStickersCollection,
  shouldNoindexCategoryHub,
  shouldNoindexStickersCollection,
  stickersCollectionDocumentTitle,
  stickersCollectionMetaDescription,
} from './stickersCollectionSeo'

const liveCms = [
  {
    category: 'stickers',
    title: 'Stationery Essentials',
    linkUrl: '/stickers/stationery',
    pageTitle: 'Carry Your Name with Joy!',
    pageSubtitle: 'Discover our collection of cute and durable holders designed to protect your personalised label',
    isActive: true,
  },
  {
    category: 'stickers',
    title: 'Mixed Labels',
    linkUrl: '/stickers/mixed-labels',
    pageTitle: 'Mixed Labels',
    pageSubtitle: 'Limited Edition Mixed labels',
    isActive: true,
  },
  {
    category: 'stickers',
    title: 'Kids',
    linkUrl: '/stickers/kids',
    pageTitle: 'Kids Stickers',
    isActive: false,
  },
]

describe('resolveStickersCollection', () => {
  it('uses CMS page titles for stationery instead of the URL slug', () => {
    const resolved = resolveStickersCollection('stationery', liveCms)
    expect(resolved.title).toBe('Stationery Essentials')
    expect(resolved.pageTitle).toBe('Carry Your Name with Joy!')
    expect(stickersCollectionDocumentTitle(resolved)).toBe('Stationery Essentials – Carry Your Name with Joy!')
    expect(resolved.isActive).toBe(true)
  })

  it('keeps descriptive search titles and shortens long slogans', () => {
    const titleFor = (title: string, pageTitle: string) =>
      stickersCollectionDocumentTitle({ ...resolveStickersCollection('seasonal', []), title, pageTitle })
    expect(titleFor('Mixed Labels', 'Mixed Labels')).toBe('Mixed Labels')
    expect(titleFor('Kids', 'Kids Stickers')).toBe('Kids Stickers')
    expect(titleFor('Seasonal', 'Our Seasonal Picks')).toBe('Our Seasonal Picks')
    expect(titleFor('Set', 'Set')).toBe('Set')
    expect(titleFor('Seasonal', 'Celebrate every moment of the year with bright colours')).toBe('Seasonal')
    expect(titleFor('', '')).toBe('Stickers')
  })

  it('describes each collection in natural words', () => {
    const stationery = stickersCollectionMetaDescription(resolveStickersCollection('stationery', liveCms))
    expect(stationery).toContain('Shop Stationery Essentials for personalised labels at Selpic')
    const mixed = stickersCollectionMetaDescription(resolveStickersCollection('mixed-labels', liveCms))
    expect(mixed).toContain('Shop Mixed Labels at Selpic')
    expect(stickersCollectionMetaDescription(resolveStickersCollection('basic', []))).toContain(
      'Shop Basic stickers and labels at Selpic'
    )
  })

  it('resolves mixed-labels from CMS and keeps the collection active', () => {
    const resolved = resolveStickersCollection('mixed-labels', liveCms)
    expect(resolved.pageTitle).toBe('Mixed Labels')
    expect(shouldNoindexStickersCollection('mixed-labels', liveCms)).toBe(false)
  })

  it('falls back to Stationery Essentials when CMS is empty', () => {
    const resolved = resolveStickersCollection('stationery', [])
    expect(resolved.title).toBe('Stationery Essentials')
    expect(resolved.pageTitle).toBe('Stationery Essentials')
    expect(shouldNoindexStickersCollection('stationery', [])).toBe(false)
  })

  it('noindexes inactive kids even when the page stays reachable', () => {
    expect(shouldNoindexStickersCollection('kids', liveCms)).toBe(true)
    expect(shouldNoindexStickersCollection('kids', [])).toBe(true)
  })
})

describe('shouldNoindexCategoryHub', () => {
  it('noindexes stamps and phone cases until CMS reactivates them', () => {
    expect(shouldNoindexCategoryHub('/stamp', [])).toBe(true)
    expect(
      shouldNoindexCategoryHub('/phone-cases', [
        { title: 'Phone Cases', linkUrl: '/phone-cases', isActive: false },
      ])
    ).toBe(true)
    expect(
      shouldNoindexCategoryHub('/stamp', [{ title: 'Stamps', linkUrl: '/stamp', isActive: true }])
    ).toBe(false)
  })
})
