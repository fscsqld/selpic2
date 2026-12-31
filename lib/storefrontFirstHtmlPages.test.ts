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
    expect(promoPage).toContain('Promo Codes')
    expect(promoPage).not.toContain('Game Promo Codes')
    expect(promoPage).toContain('No promo codes from the game yet.')
    expect(promoPage).not.toContain('Loading...')
  })

  it('passes Market S hub CMS into /hot-goods first HTML', () => {
    const hotGoodsPage = readAppFile('app/hot-goods/page.tsx')
    const hotGoodsClient = readAppFile('app/hot-goods/HotGoodsClient.tsx')
    expect(hotGoodsPage).toContain('readStorefrontHotGoodsHubCms')
    expect(hotGoodsPage).toContain('initialHeroSlides={initialHubCms.heroSlides}')
    expect(hotGoodsClient).toContain('return initialHeroSlides')
    expect(hotGoodsClient).not.toContain('if (!isMounted || !contentHydrated) {\n      return []')
  })

  it('gives customize routes their own titles and noindex', () => {
    const customizeLayout = readAppFile('app/customize/layout.tsx')
    const customizePage = readAppFile('app/customize/page.tsx')
    const bundleLayout = readAppFile('app/bundle/customize/layout.tsx')
    const bundlePage = readAppFile('app/bundle/customize/page.tsx')
    expect(customizeLayout).toContain("title: 'Custom Design Studio'")
    expect(readAppFile('app/custom-design/layout.tsx')).toContain("title: 'Custom Design Studio'")
    expect(customizeLayout).toContain('index: false')
    expect(customizePage).toContain('Redirecting to Custom Design Studio...')
    expect(customizePage).toContain('Suspense fallback={null}')
    expect(customizePage).not.toContain('Loading...')
    expect(bundleLayout).toContain("title: 'Bundle Customization'")
    expect(bundleLayout).toContain('index: false')
    expect(bundlePage).toContain('Bundle Customization')
    expect(bundlePage).toContain('Suspense fallback={null}')
    expect(bundlePage).not.toContain('Loading...')
  })

  it('uses current shopping category names and singular review grammar', () => {
    const benefits = readAppFile('app/benefits/BenefitsClient.tsx')
    const checkout = readAppFile('app/checkout/page.tsx')
    const cart = readAppFile('app/cart/page.tsx')
    const productCard = readAppFile('components/ProductCard.tsx')
    expect(benefits).toContain('>Stickers</th>')
    expect(benefits).toContain('>Market S</th>')
    expect(benefits).not.toContain('Stickers/Stamps')
    expect(benefits).not.toContain('Phone Cases')
    expect(benefits).not.toContain('Phonecase')
    expect(checkout).toContain('Market S:')
    expect(checkout).not.toContain('Market S / Phone Cases')
    expect(checkout).not.toContain('Stickers/Stamps')
    expect(checkout).not.toContain('Phonecase')
    expect(cart).toContain('Stickers:')
    expect(cart).not.toContain('Stickers/Stamps')
    expect(checkout).toContain('formatGstIncludedOnMerchandise(subtotal, merchandiseDiscountForGst)')
    expect(checkout).not.toContain('formatGstIncludedAud(total)')
    expect(checkout).not.toContain('$0.00')
    expect(productCard).toContain('formatReviewCountLabel(reviewCount)')
  })
})
