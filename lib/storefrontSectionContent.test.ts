import { describe, expect, it } from 'vitest'
import { pickStorefrontSectionContent } from './storefrontSectionContent'

describe('pickStorefrontSectionContent', () => {
  it('uses server CMS rows before hydrate', () => {
    expect(pickStorefrontSectionContent(false, [{ id: 'store' }], [{ id: 'ssr' }])).toEqual([
      { id: 'ssr' },
    ])
  })

  it('uses store rows after hydrate when present', () => {
    expect(pickStorefrontSectionContent(true, [{ id: 'store' }], [{ id: 'ssr' }])).toEqual([
      { id: 'store' },
    ])
  })

  it('falls back when one side is empty', () => {
    expect(pickStorefrontSectionContent(false, [{ id: 'store' }], [])).toEqual([{ id: 'store' }])
    expect(pickStorefrontSectionContent(true, [], [{ id: 'ssr' }])).toEqual([{ id: 'ssr' }])
  })
})
