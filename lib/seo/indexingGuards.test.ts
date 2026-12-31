import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import robots from '@/app/robots'
import { COMPANY_CONTACT } from '@/lib/companyLegal'
import { getPublicSiteUrl } from '@/lib/publicSiteUrl'
import {
  isUnknownStickersCollection,
  resolveStickersCollection,
  stickersCollectionMetaDescription,
} from '@/lib/stickersCollectionSeo'
import { selectStickersHubCms } from '@/lib/stickersHubCms'
import { isStorefrontCmsLive } from '@/lib/storefrontSectionContent'
import { buildStorefrontSitemapListingPaths } from '@/lib/storefrontSitemapPaths'
import { CRAWLER_RENDER_API_ALLOWS, isCrawlAllowed } from './crawlerRules'
import { buildOrganizationPostalAddress } from './organizationAddress'
import { buildProductBrowseLinks, buildProductMetaDescription } from './productSeo'
import { shouldKeepLastGoodRender } from './revalidationGuard'

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')

function listFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      if (path !== 'app/admin' && path !== 'app/api') listFiles(path, out)
    } else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')) out.push(path)
  }
  return out
}

describe('crawler access', () => {
  it('serves the shared rules from robots.ts', () => {
    const rules = robots().rules as Array<{ allow: string[]; disallow: string[] }>
    expect(rules[0].allow).toEqual(expect.arrayContaining(CRAWLER_RENDER_API_ALLOWS))
    expect(isCrawlAllowed('/api/storefront-media?u=x', rules[0].allow, rules[0].disallow)).toBe(true)
  })

  it('lets crawlers load images, catalog, reviews and community posts', () => {
    for (const path of [
      '/api/storefront-media?u=https%3A%2F%2Fx',
      '/api/catalog/public',
      '/api/media/public?productId=1',
      '/api/community/public',
      '/api/products/1776300849353/reviews',
    ]) {
      expect(isCrawlAllowed(path), path).toBe(true)
    }
  })

  it('keeps private and write APIs blocked', () => {
    for (const path of [
      '/api/site-config/public',
      '/api/admin/orders',
      '/api/catalog/products',
      '/api/products/1/like',
      '/api/analytics/pageview',
      '/api/storefront-media',
      '/admin/products',
      '/checkout',
      '/login?next=/cart',
    ]) {
      expect(isCrawlAllowed(path), path).toBe(false)
    }
  })

  it('marks every crawlable JSON API noindex', () => {
    const config = read('next.config.js')
    for (const rule of CRAWLER_RENDER_API_ALLOWS.filter((r) => !r.includes('storefront-media'))) {
      expect(config).toContain(`'${rule.replace('*', ':id')}'`)
    }
  })
})

describe('sitemap and route coverage', () => {
  it('lists only crawlable, indexable routes', () => {
    const paths = buildStorefrontSitemapListingPaths({
      subcategoryItems: [
        { category: 'stickers', title: 'Basic', linkUrl: '/stickers/basic', isActive: true },
        { category: 'stickers', title: 'Tool', linkUrl: '/stickers/customize', isActive: true },
      ],
    }).map((p) => p.path)
    expect(paths).not.toContain('/stickers/customize')
    for (const { path } of buildStorefrontSitemapListingPaths({})) {
      expect(isCrawlAllowed(path || '/'), path).toBe(true)
      const layout = `app${path}/layout.tsx`
      if (path && existsSync(join(process.cwd(), layout))) {
        expect(read(layout), path).not.toMatch(/buildNoindexMetadata|metadata: Metadata[\s\S]*index: false/)
      }
    }
  })

  it('keeps the per-browser promo codes page out of search but crawlable', () => {
    expect(read('app/promo-codes/layout.tsx')).toContain('index: false')
    expect(buildStorefrontSitemapListingPaths({}).map((p) => p.path)).not.toContain('/promo-codes')
    expect(isCrawlAllowed('/promo-codes')).toBe(true)
  })

  it('gives every public route its own metadata or a robots block', () => {
    const missing = listFiles('app')
      .filter((f) => f.endsWith('/page.tsx') && f !== 'app/page.tsx')
      .filter((f) => {
        const dir = f.slice(0, -'/page.tsx'.length)
        if (!isCrawlAllowed(dir.slice(3))) return false
        const sources = [f, `${dir}/layout.tsx`].filter((s) => existsSync(join(process.cwd(), s)))
        return !sources.some((s) => /export (const metadata|async function generateMetadata)/.test(read(s)))
      })
    // /stickers/customize/mixed inherits the noindex from its parent customize layout.
    expect(missing).toEqual(['app/stickers/customize/mixed/page.tsx'])
  })

  it('refreshes prerendered CMS pages and the sitemap', () => {
    expect(read('app/sitemap.ts')).toContain('export const revalidate')
    expect(read('app/sitemap.ts')).not.toContain('new Date()')
    const readers = /readStorefront(CatalogProducts|SectionContent|CmsNav|HomeCmsSnapshot|BenefitsCms)\(/
    for (const file of listFiles('app').filter((f) => /\/(page|layout)\.tsx$/.test(f) && !f.includes('['))) {
      if (!readers.test(read(file))) continue
      const source = read(file) + (file.startsWith('app/stickers/') ? read('app/stickers/layout.tsx') : '')
      expect(source, file).toContain('export const revalidate')
    }
  })

  it('keeps the last good render only at production runtime', () => {
    expect(shouldKeepLastGoodRender({ VERCEL_ENV: 'production' })).toBe(true)
    expect(shouldKeepLastGoodRender({ VERCEL_ENV: 'production', NEXT_PHASE: 'phase-production-build' })).toBe(false)
    expect(shouldKeepLastGoodRender({})).toBe(false)
  })

  it('redirects the Vercel host straight to www', () => {
    const { redirects } = JSON.parse(read('vercel.json'))
    for (const r of redirects) expect(r.destination).toMatch(/^https:\/\/www\.selpic\.com\.au\//)
  })

  it('pins the homepage canonical to the absolute site origin', () => {
    // Vercel ISR regenerates the root as `/index`, which a relative canonical would leak.
    const home = read('app/page.tsx')
    expect(home).toContain('const homeUrl = getPublicSiteUrl()')
    expect(home).toContain('alternates: { canonical: homeUrl }')
    expect(getPublicSiteUrl()).toMatch(/^https?:\/\/[^/]+$/)
  })

  it('lets the homepage inherit the root layout share metadata', () => {
    const metadata = read('app/page.tsx').match(/export const metadata[^=]*=\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(metadata).toContain('alternates')
    expect(metadata).not.toMatch(/openGraph|twitter/)
    expect(read('app/layout.tsx')).toContain('url: siteUrl')
  })
})

describe('server CMS survives until remote sync', () => {
  it('holds server CMS while the store is unsynced', () => {
    expect(isStorefrontCmsLive(false, true, true)).toBe(false)
    expect(isStorefrontCmsLive(true, false, true)).toBe(false)
    expect(isStorefrontCmsLive(true, true, true)).toBe(true)
    expect(isStorefrontCmsLive(true, false, false)).toBe(true)
  })

  it('gates every consumer of server CMS', () => {
    for (const file of [...listFiles('app'), ...listFiles('components')]) {
      const source = read(file)
      if (/pickStorefrontSectionContent\(/.test(source)) expect(source, file).toContain('isStorefrontCmsLive(')
      if (/pickJsonLdShippingOptions\(/.test(source)) expect(source, file).toContain('mounted && siteConfigRemoteSynced')
    }
    for (const file of [
      'app/benefits/BenefitsClient.tsx',
      'app/hot-goods/HotGoodsClient.tsx',
      'app/stickers/StickersHubClient.tsx',
      'app/stickers/basic/BasicStickersClient.tsx',
      'app/stickers/premium/PremiumStickersClient.tsx',
      'app/stickers/[subcategory]/SubcategoryStickersClient.tsx',
    ]) {
      expect(read(file), file).toContain('isStorefrontCmsLive(')
    }
  })

  it('applies the same content migrations on the server as in the store', () => {
    const store = read('lib/contentStore.ts')
    const start = store.indexOf('export function normalizeRehydratedContentStoreState')
    const block = store.slice(start, store.indexOf('state.heroSlides', start))
    const migrations = new Set(block.match(/migrate\w+ContentItems/g))
    expect(migrations.size).toBeGreaterThan(2)
    const server = read('lib/server/readStorefrontCmsSnapshot.ts')
    for (const name of migrations) expect(server).toContain(`${name}(`)
  })
})

describe('sticker collections', () => {
  const subs = [
    { category: 'stickers', title: 'Stationery Essentials', linkUrl: 'stickers/Stationery', isActive: true, order: 2 },
    { category: 'stickers', title: 'Basic', linkUrl: '/stickers/basic', isActive: true, order: 1 },
    { category: 'stickers', title: 'kids', linkUrl: '/stickers/kids', isActive: false, order: 3 },
  ]
  const products = [{ category: 'Stickers', subcategory: 'Seasonal' }]

  it('selects active cards in order for first HTML', () => {
    const cms = selectStickersHubCms({
      subcategoryItems: subs,
      categoryHeroSlides: [{ category: 'hot-goods', isActive: true }, { category: 'stickers', isActive: true }],
      categoryItems: [{ title: 'Stickers', linkUrl: '/stickers', isActive: true }],
    })
    expect(cms?.subcategories.map((s) => s.linkUrl)).toEqual(['/stickers/basic', '/stickers/stationery'])
    expect(cms?.heroSlides).toHaveLength(1)
    expect(cms?.category?.emoji).toBe('')
    expect(selectStickersHubCms(null)).toBeNull()
    expect(selectStickersHubCms({})).toBeNull()
  })

  it('404s only slugs unknown to both CMS and catalog', () => {
    expect(isUnknownStickersCollection('doesnotexist', subs, products)).toBe(true)
    expect(isUnknownStickersCollection('constructor', subs, products)).toBe(true)
    expect(isUnknownStickersCollection('kids', subs, products)).toBe(false)
    expect(isUnknownStickersCollection('seasonal', subs, products)).toBe(false)
    expect(isUnknownStickersCollection('doesnotexist', [], products)).toBe(false)
    expect(isUnknownStickersCollection('doesnotexist', subs, [])).toBe(false)
  })

  it('tolerates malformed slugs and ends sentences in descriptions', () => {
    expect(() => resolveStickersCollection('100%', subs)).not.toThrow()
    const c = resolveStickersCollection('mixed-labels', [])
    expect(stickersCollectionMetaDescription(c)).toContain('labels. Shop')
    expect(stickersCollectionMetaDescription(resolveStickersCollection('basic', []))).not.toContain('..')
  })
})

describe('product SEO', () => {
  const spec = '30×15mm | 24 Labels per Sheet '
  it('makes shared spec lines unique and readable', () => {
    const a = buildProductMetaDescription({ name: 'Crystal Clear', description: spec, detailDescription: 'Crystal Clear Labels\nKey Features\n1. Catchphrase\nSeamless clarity for drinkware.' })
    expect(a).toBe('Crystal Clear. 30×15mm | 24 Labels per Sheet. Seamless clarity for drinkware.')
    expect(buildProductMetaDescription({ name: 'Pearl White', description: spec })).not.toBe(a)
  })

  it('keeps long copy, trims on a word, and handles empty copy', () => {
    const long = 'Firming hydrogel mask '.repeat(12)
    const out = buildProductMetaDescription({ name: 'Mask', description: long })
    expect(out.startsWith('Firming')).toBe(true)
    expect(out.length).toBeLessThanOrEqual(160)
    expect(out).toMatch(/(Firming|hydrogel|mask)…$/)
    expect(buildProductMetaDescription({ name: 'Mask' })).toContain('Mask.')
  })

  it('links every product to its hub and neighbours', () => {
    const catalog = Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: `P${i}`, category: 'Stickers', subcategory: 'Basic' }))
    const inbound = new Set<string>()
    for (const p of catalog) {
      const { hub, related } = buildProductBrowseLinks(p, catalog)
      expect(hub?.href).toBe('/stickers')
      expect(related).toHaveLength(6)
      expect(related.map((r) => r.href)).not.toContain(`/products/${p.id}`)
      related.forEach((r) => inbound.add(r.href))
    }
    expect(inbound.size).toBe(10)
    const solo = { id: 'm', name: 'Mask', category: 'HotGoods' }
    expect(buildProductBrowseLinks(solo, [solo])).toEqual({ hub: { href: '/hot-goods', label: 'Market S' }, related: [] })
    expect(buildProductBrowseLinks(null, catalog)).toEqual({ hub: null, related: [] })
  })

  it('splits the company address for structured data', () => {
    expect(buildOrganizationPostalAddress(COMPANY_CONTACT.address)).toMatchObject({ addressRegion: 'QLD', postalCode: '4122' })
    expect(buildOrganizationPostalAddress('Somewhere').streetAddress).toBe('Somewhere')
  })
})
