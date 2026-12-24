import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function readAppFile(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8')
}

describe('storefront first HTML pages', () => {
  it('keeps Help FAQ answers in the initial accordion markup', () => {
    const helpPage = readAppFile('app/help/page.tsx')
    expect(helpPage).toContain('hidden={!open}')
    expect(helpPage).toContain('HelpFaqAnswer parts={item.answer}')
    expect(helpPage).not.toMatch(/\{open \? \(/)
  })

  it('does not gate /custom-design behind a Loading fallback', () => {
    const customDesignPage = readAppFile('app/custom-design/page.tsx')
    expect(customDesignPage).toContain('Custom Design Studio')
    expect(customDesignPage).toContain('Suspense fallback={null}')
    expect(customDesignPage).not.toContain('Loading...')
  })

  it('does not gate /promo-codes behind a Loading state', () => {
    const promoPage = readAppFile('app/promo-codes/page.tsx')
    expect(promoPage).toContain('Game Promo Codes')
    expect(promoPage).toContain('No promo codes from the game yet.')
    expect(promoPage).not.toContain('Loading...')
  })
})
