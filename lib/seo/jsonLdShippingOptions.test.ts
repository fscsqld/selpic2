import { describe, expect, it } from 'vitest'
import { pickJsonLdShippingOptions } from './jsonLdShippingOptions'

const cms = [{ id: 'tracked-letter', price: 5.6 }]
const defaults = [{ id: 'tracked-letter', price: 8.1 }]

describe('pickJsonLdShippingOptions', () => {
  it('uses server CMS prices before mount even if the store still has defaults', () => {
    expect(pickJsonLdShippingOptions(false, defaults, cms)).toEqual(cms)
  })

  it('follows the store after mount so later Admin edits appear', () => {
    expect(pickJsonLdShippingOptions(true, cms, defaults)).toEqual(cms)
  })

  it('falls back when one side is empty', () => {
    expect(pickJsonLdShippingOptions(false, defaults, [])).toEqual(defaults)
    expect(pickJsonLdShippingOptions(true, [], cms)).toEqual(cms)
  })
})
