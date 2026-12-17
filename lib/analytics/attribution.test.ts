import { describe, expect, it } from 'vitest'
import {
  classifyTrafficSource,
  parseUtmFromSearch,
  sanitizeUtmValue,
} from './attribution'
import { buildTrafficSources } from './trafficMetrics'

describe('sanitizeUtmValue', () => {
  it('decodes, lowercases, and caps long campaign names', () => {
    expect(sanitizeUtmValue(' Instagram ')).toBe('instagram')
    expect(sanitizeUtmValue('Dec%20Labels')).toBe('dec labels')
    expect(sanitizeUtmValue('x'.repeat(120)).length).toBe(80)
    expect(sanitizeUtmValue('bad\u0000value')).toBe('badvalue')
  })
})

describe('classifyTrafficSource', () => {
  it('lets UTM win over a Google referrer', () => {
    expect(
      classifyTrafficSource({
        utm_source: 'instagram',
        utm_medium: 'social',
        utm_campaign: 'dec_labels',
        referrer: 'https://www.google.com/',
      })
    ).toEqual({
      source: 'instagram',
      medium: 'social',
      campaign: 'dec_labels',
      content: '',
      term: '',
    })
  })

  it('treats empty, shop, and www/apex self-referrers as Direct', () => {
    expect(classifyTrafficSource({ referrer: '' }).source).toBe('Direct')
    expect(classifyTrafficSource({ referrer: 'https://www.selpic.com.au/stickers' }).source).toBe('Direct')
    expect(classifyTrafficSource({ referrer: 'https://selpic.com.au/cart' }).source).toBe('Direct')
  })

  it('classifies Google organic and Instagram app hosts', () => {
    expect(classifyTrafficSource({ referrer: 'https://www.google.com.au/search?q=selpic' })).toMatchObject({
      source: 'google',
      medium: 'organic',
    })
    expect(classifyTrafficSource({ referrer: 'https://l.instagram.com/' })).toMatchObject({
      source: 'instagram',
      medium: 'social',
    })
  })

  it('parses landing search params and ignores unrelated query keys', () => {
    expect(parseUtmFromSearch('?utm_source=Facebook&utm_campaign=kbeauty_launch&color=red')).toMatchObject({
      source: 'facebook',
      campaign: 'kbeauty_launch',
    })
  })
})

describe('buildTrafficSources', () => {
  it('keeps source shop visitors equal to period shop visitors and skips internal IDs', () => {
    const result = buildTrafficSources(
      [
        {
          day: '2026-12-17',
          visitor_id: 'instagrambrowser',
          path: '/stickers',
          utm_source: 'instagram',
          utm_medium: 'social',
          utm_campaign: 'dec_labels',
          created_at: '2026-12-17T01:00:00.000Z',
        },
        {
          day: '2026-12-17',
          visitor_id: 'instagrambrowser',
          path: '/cart',
          referrer: 'https://www.selpic.com.au/stickers',
          created_at: '2026-12-17T01:05:00.000Z',
        },
        {
          day: '2026-12-17',
          visitor_id: 'googlebrowser1',
          path: '/hot-goods',
          referrer: 'https://www.google.com/',
          created_at: '2026-12-17T02:00:00.000Z',
        },
        {
          day: '2026-12-17',
          visitor_id: 'directbrowser1',
          path: '/about',
          created_at: '2026-12-17T03:00:00.000Z',
        },
        {
          day: '2026-12-17',
          visitor_id: 'ownerbrowser1',
          path: '/checkout',
          utm_source: 'instagram',
          created_at: '2026-12-17T04:00:00.000Z',
        },
      ],
      ['ownerbrowser1']
    )

    expect(result.shopVisitors).toBe(3)
    expect(result.rows.reduce((sum, row) => sum + row.shopVisitors, 0)).toBe(3)
    expect(result.rows.find((row) => row.source === 'instagram')).toMatchObject({
      campaign: 'dec_labels',
      shopVisitors: 1,
      product: 1,
      cart: 1,
    })
    expect(result.rows.find((row) => row.source === 'google')?.shopVisitors).toBe(1)
    expect(result.rows.find((row) => row.source === 'Direct')?.shopVisitors).toBe(1)
  })

  it('upgrades a Direct first hit when a later row in the period has UTM', () => {
    const result = buildTrafficSources([
      {
        day: '2026-12-16',
        visitor_id: 'upgradebrowser',
        path: '/',
        created_at: '2026-12-16T01:00:00.000Z',
      },
      {
        day: '2026-12-17',
        visitor_id: 'upgradebrowser',
        path: '/stickers',
        utm_source: 'instagram',
        utm_campaign: 'bio',
        created_at: '2026-12-17T01:00:00.000Z',
      },
    ])
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]).toMatchObject({
      source: 'instagram',
      campaign: 'bio',
      shopVisitors: 1,
      product: 1,
    })
  })
})
