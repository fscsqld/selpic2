import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const searchPages = readFileSync(join(process.cwd(), 'lib/storefrontSearchPages.ts'), 'utf8')

describe('storefront search page labels', () => {
  it('uses Custom Design Studio and checkout-oriented Promo Codes copy', () => {
    expect(searchPages).toContain("label: 'Custom Design Studio'")
    expect(searchPages).toContain("label: 'Promo Codes'")
    expect(searchPages).toContain('Name Match reward codes to use at checkout')
    expect(searchPages).not.toContain("label: 'Custom Design'")
  })

  it('keeps Custom Design as a search keyword for the studio page', () => {
    expect(searchPages).toContain("'custom design'")
    expect(searchPages).toContain("'custom design studio'")
  })
})
