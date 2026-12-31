import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveAboutSecondaryButton } from './aboutPageContent'
import { applyMainSlideSetting, needsSeparateFadeLayer } from './categoryHeroSlideSettings'
import { lastCmsItemDeleteBlockMessage, sortCmsItemsByOrder, sortHeroSlidesByOrder } from './cmsAdminGuards'
import {
  cmsContentFieldShape,
  cmsContentRemovalEffect,
  cmsContentUsage,
  isManagedCmsContentSection,
  knownCmsContentTitles,
  missingCmsContentTitles,
  normalizeCmsContentOrder,
  resolveCmsContentTitle,
} from './cmsContentFields'
import { heroEventDateToInput, heroEventEndFromInput, heroEventStartFromInput } from './heroEventDates'
import {
  countProductsForCategoryCard,
  findCustomDesignCategory,
  overriddenHomepageCategoryLink,
  shouldShowHomepageCategoryProductCount,
} from './homepageCategoryCard'
import { resolveStorefrontImageSrc } from './optimizeStorefrontImageUrl'
import { isEmojiSidebarIcon, resolveSidebarMenuHref } from './sidebarMenuLink'
import { productBelongsToStickersCollection } from './stickersCollectionSeo'
import { findStickersSubcategoryTitle, productMatchesStickersSubcategorySlug } from './stickersSubcategoryHref'
import {
  DEFAULT_PICKUP_BUSINESS_HOURS,
  migrateLegacyContactHoursContentItems,
  migrateLegacyPickupBusinessHours,
} from './storeBusinessHours'
import { prepareStorefrontFooterQuickLinks, resolveFooterQuickEditLabel } from './storefrontFooterLinks'
import {
  defaultSubcategoryPageTitle,
  findSubcategoryLinkConflict,
  subcategoryImageForIconType,
  validateSubcategoryLinkUrl,
} from './subcategoryLinkUrl'

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')
const manager = (name: string) => read(`app/admin/content/components/${name}.tsx`)
const admin = read('app/admin/content/page.tsx')

describe('category cards', () => {
  const counts = { stickers: 20, stamps: 2, phoneCases: 3, marketS: 9, bundles: 1, byCategory: { gifts: 4 } }

  it('finds a renamed Custom Design card by link, id, then title', () => {
    const byLink = { id: 'x', title: 'Custom Design Studio', linkUrl: 'Custom-Design/' }
    const byId = { id: 'category-6', title: 'Studio', linkUrl: '/studio' }
    const byTitle = { id: 'y', title: 'Custom Design', linkUrl: '' }
    expect(findCustomDesignCategory([byTitle, byId, byLink])).toBe(byLink)
    expect(findCustomDesignCategory([byTitle, byId])).toBe(byId)
    expect(findCustomDesignCategory([byTitle])).toBe(byTitle)
    expect(findCustomDesignCategory(null)).toBeUndefined()
    for (const file of [
      'app/custom-design/page.tsx',
      'app/stickers/customize/page.tsx',
      'components/mixedLabels/MixedLabelsCustomizeClient.tsx',
    ]) {
      expect(read(file), file).toContain('findCustomDesignCategory(')
    }
  })

  it('keeps counts stable after a rename', () => {
    expect(shouldShowHomepageCategoryProductCount('Custom Design Studio', 5, '/custom-design')).toBe(false)
    expect(shouldShowHomepageCategoryProductCount('Stickers', 5, '/stickers')).toBe(true)
    expect(countProductsForCategoryCard({ title: 'K-Beauty', linkUrl: '/hot-goods' }, counts)).toBe(9)
    expect(countProductsForCategoryCard({ title: 'Market S', linkUrl: '' }, counts)).toBe(9)
    expect(countProductsForCategoryCard({ title: 'Gifts', linkUrl: '/gifts' }, counts)).toBe(4)
    expect(overriddenHomepageCategoryLink('Market S', '/sale')).toBe('/hot-goods')
    expect(overriddenHomepageCategoryLink('Market S', '/hot-goods')).toBe('')
  })
})

describe('category background slides', () => {
  it('applies main slider changes to every device', () => {
    const form = { speed: 3, opacity: 1, responsive: { mobile: { speed: 3, opacity: 1 }, desktop: { speed: 5, opacity: 1 } } }
    const next = applyMainSlideSetting(form, 'opacity', 0)
    expect(next.opacity).toBe(0)
    expect(next.responsive).toEqual({ mobile: { speed: 3, opacity: 0 }, desktop: { speed: 5, opacity: 0 } })
    expect(read('lib/contentStore.ts')).toContain('slide.opacity ?? 0.3')
  })

  it('splits the fade layer only below full opacity', () => {
    expect(needsSeparateFadeLayer('fade', 1)).toBe(false)
    expect(needsSeparateFadeLayer('fade', 0.5)).toBe(true)
    expect(needsSeparateFadeLayer('slide', 0.5)).toBe(false)
  })
})

describe('sticker subcategories', () => {
  it('matches legacy names, aliases and renamed CMS titles', () => {
    expect(productMatchesStickersSubcategorySlug('Basic', 'basic')).toBe(true)
    expect(productMatchesStickersSubcategorySlug('kids', 'kids')).toBe(true)
    expect(productMatchesStickersSubcategorySlug('Custom', 'custom')).toBe(true)
    expect(productMatchesStickersSubcategorySlug('Bespoke Labels', 'custom')).toBe(true)
    expect(productMatchesStickersSubcategorySlug('Everyday', 'basic', 'Everyday')).toBe(true)
    expect(productMatchesStickersSubcategorySlug('Basic', 'basic', 'Everyday')).toBe(true)
    expect(productMatchesStickersSubcategorySlug('Premium', 'basic', 'Everyday')).toBe(false)
    expect(productMatchesStickersSubcategorySlug(undefined, 'basic')).toBe(false)
  })

  it('uses the CMS title in the server-side collection filter', () => {
    const rows = [{ category: 'stickers', title: 'Everyday', linkUrl: '/stickers/basic', isActive: true }]
    expect(findStickersSubcategoryTitle(rows, 'basic')).toBe('Everyday')
    expect(productBelongsToStickersCollection('Everyday', 'basic', rows)).toBe(true)
    expect(productBelongsToStickersCollection('Basic', 'basic')).toBe(true)
  })

  it('validates links and keeps non-sticker titles plain', () => {
    expect(defaultSubcategoryPageTitle('stickers', 'Basic')).toBe('Basic Stickers')
    expect(defaultSubcategoryPageTitle('hot-goods', 'Masks')).toBe('Masks')
    expect(subcategoryImageForIconType('emoji', 'https://x/y.webp')).toBe('')
    expect(subcategoryImageForIconType('image', 'https://x/y.webp')).toBe('https://x/y.webp')
    expect(validateSubcategoryLinkUrl('stickers', 'stickers/Stationery')).toBeNull()
    expect(validateSubcategoryLinkUrl('stickers', '/about')).toBeTruthy()
    expect(validateSubcategoryLinkUrl('stickers', '/stickers/a?b=1')).toBeTruthy()
    const siblings = [{ id: '1', title: 'Mixed Labels', linkUrl: '/stickers/mixed-labels' }]
    expect(findSubcategoryLinkConflict('stickers', 'Mixed Packs', '', siblings)?.href).toBe('/stickers/mixed-labels')
    expect(findSubcategoryLinkConflict('stickers', 'Mixed Labels', '', siblings, '1')).toBeNull()
  })
})

describe('about secondary buttons', () => {
  const rows = (label: string, linkUrl: string) => [
    { title: 'Hero Customize Button', type: 'text', content: label },
    { title: 'Hero Customize Button Link', type: 'link', linkUrl },
  ]
  const resolve = (label: string, link: string) =>
    resolveAboutSecondaryButton(rows(label, link), 'Hero Customize Button', '/hot-goods')

  it('shows only a complete, distinct, current button', () => {
    expect(resolve('Name Stickers', '/stickers')).toEqual({ label: 'Name Stickers', href: '/stickers' })
    expect(resolve('', '/stickers')).toBeNull()
    expect(resolve('Go', '')).toBeNull()
    expect(resolve('Go', '/hot-goods/')).toBeNull()
    expect(resolve('Go', '/stamp')).toBeNull()
    expect(resolve('Go', '/phone-cases')).toBeNull()
  })
})

describe('business hours migration', () => {
  const weekday = { open: '09:00', close: '17:00', closed: false }
  const legacy = {
    monday: weekday, tuesday: weekday, wednesday: weekday, thursday: weekday, friday: weekday,
    saturday: { open: '09:00', close: '13:00', closed: false },
    sunday: { closed: true },
  }

  it('migrates only the exact legacy week', () => {
    expect(migrateLegacyPickupBusinessHours(legacy).monday).toEqual(DEFAULT_PICKUP_BUSINESS_HOURS.monday)
    const edited = { ...legacy, friday: { ...weekday, close: '18:00' } }
    expect(migrateLegacyPickupBusinessHours(edited).monday.close).toBe('17:00')
    expect(migrateLegacyPickupBusinessHours({ ...DEFAULT_PICKUP_BUSINESS_HOURS, monday: weekday }).monday.close).toBe('17:00')
  })

  it('keeps custom contact hours text', () => {
    const row = { section: 'refund', title: 'Contact Hours', content: 'Call us Tue–Sat 10am-5pm' }
    expect(migrateLegacyContactHoursContentItems([row])[0]).toBe(row)
  })
})

describe('content fields', () => {
  const pages: Record<string, string> = {
    about: 'app/about/AboutClient.tsx',
    privacy: 'app/privacy/PrivacyClient.tsx',
    terms: 'app/terms/TermsClient.tsx',
    refund: 'app/refund/RefundClient.tsx',
  }

  it.each(Object.keys(pages))('%s registry matches what the page reads', (section) => {
    const src = read(pages[section])
    const used = new Set<string>()
    for (const m of src.matchAll(/(?:getContent|getLinkUrl)\((['"])(.+?)\1/g)) {
      const title = resolveCmsContentTitle(section, m[2])
      expect(title, m[2]).toBeTruthy()
      used.add(title!)
    }
    for (const m of src.matchAll(/resolveAboutSecondaryButton\(\s*\w+,\s*'([^']+)'/g)) {
      used.add(m[1]).add(`${m[1]} Link`)
    }
    expect([...used].sort()).toEqual([...knownCmsContentTitles(section)].sort())
  })

  it('knows every Quick Edit field', () => {
    const cards = admin.match(/<QuickEditCard[\s\S]*?\/>/g) || []
    let checked = 0
    for (const card of cards) {
      const title = card.match(/\btitle="([^"]+)"/)?.[1]
      const section = card.match(/\bsection="([^"]+)"/)?.[1]
      if (!title || !section || title.endsWith('Link URL')) continue
      expect(cmsContentUsage(section, title), `${section}: ${title}`).not.toBe('unused')
      checked++
    }
    expect(checked).toBeGreaterThan(100)
  })

  it('marks leftover rows as unused', () => {
    expect(cmsContentUsage('privacy', 'Your Rights List')).toBe('unused')
    expect(cmsContentUsage('privacy', 'Your Rights 목록')).toBe('used')
    expect(cmsContentUsage('terms', 'SELPIC Rights Title')).toBe('used')
    expect(cmsContentUsage('footer', 'Privacy Policy Link')).toBe('unused')
    expect(cmsContentUsage('footer', 'Instagram Link')).toBe('reserved')
    expect(cmsContentUsage('header', 'Stickers Link')).toBe('unused')
    expect(cmsContentUsage('header', 'constructor')).toBe('unused')
  })

  it('offers only missing known fields', () => {
    expect(isManagedCmsContentSection('bundle')).toBe(false)
    expect(missingCmsContentTitles([], 'subcategories')).toEqual([])
    const missing = missingCmsContentTitles([{ section: 'how-it-works', title: 'How It Works 제목' }], 'how-it-works')
    expect(missing).not.toContain('How It Works Title')
    expect(missing).toContain('Step 1 Title')
  })

  it('shows only the controls a page reads', () => {
    expect(cmsContentFieldShape('header', 'Login Button')).toMatchObject({ showContent: false, showLink: true })
    expect(cmsContentFieldShape('header', 'Logo Image')).toMatchObject({ showContent: false, showMedia: true })
    expect(cmsContentFieldShape('about', 'Hero Browse Button Link').type).toBe('link')
    expect(cmsContentFieldShape('footer', 'Quick Links Item 5 Label').allowEmpty).toBe(true)
    expect(normalizeCmsContentOrder('0.5')).toBe(0.5)
    expect(normalizeCmsContentOrder('', 7)).toBe(7)
  })

  it('explains what deactivating or deleting does', () => {
    expect(cmsContentRemovalEffect('about', 'Company Story Second Paragraph', 'deactivate')).toContain('default text')
    expect(cmsContentRemovalEffect('refund', 'Section 4 Content', 'delete')).toContain('default text')
    expect(cmsContentRemovalEffect('refund', 'Section 5 List', 'delete')).toContain('restored')
    expect(cmsContentRemovalEffect('privacy', 'FIRST LIST', 'deactivate')).toContain('hidden')
    expect(cmsContentRemovalEffect('privacy', 'Your Rights List', 'delete')).toBe('')
    expect(admin).not.toContain('...(policySection ? { title: data.title, isActive: true } : {})')
  })
})

describe('sidebar and hero', () => {
  it('passes external links through and detects emoji icons', () => {
    expect(resolveSidebarMenuHref('https://example.com/a')).toEqual({ href: 'https://example.com/a', external: true })
    expect(resolveSidebarMenuHref('stickers')).toEqual({ href: '/stickers', external: false })
    expect(resolveSidebarMenuHref('/about')).toEqual({ href: '/about', external: false })
    expect(resolveSidebarMenuHref(' ')).toBeNull()
    expect(isEmojiSidebarIcon('🏷️')).toBe(true)
    expect(isEmojiSidebarIcon('⭐')).toBe(true)
    expect(isEmojiSidebarIcon('Grid3X3')).toBe(false)
  })

  it('runs event banners for whole Brisbane days', () => {
    expect(heroEventStartFromInput('2026-12-31')?.toISOString()).toBe('2026-12-30T14:00:00.000Z')
    expect(heroEventEndFromInput('2026-12-31')?.toISOString()).toBe('2026-12-31T13:59:59.999Z')
    expect(heroEventDateToInput(heroEventStartFromInput('2026-12-31'))).toBe('2026-12-31')
    expect(heroEventDateToInput(heroEventEndFromInput('2026-12-31'))).toBe('2026-12-31')
    expect(heroEventDateToInput('2026-12-31T00:00:00.000Z')).toBe('2026-12-31')
    expect(heroEventEndFromInput('')).toBeUndefined()
    expect(heroEventDateToInput('nope')).toBe('')
  })

  it('sorts by manual order and keeps the last item', () => {
    const items = [{ id: 'b', order: 2 }, { id: 'a', order: 2 }, { id: 'c', order: 1 }]
    expect(sortCmsItemsByOrder(items).map((i) => i.id)).toEqual(['c', 'b', 'a'])
    expect(sortHeroSlidesByOrder(items).map((i) => i.id)).toEqual(['c', 'a', 'b'])
    expect(lastCmsItemDeleteBlockMessage(1, 'slide')).toContain('Deactivate')
    expect(lastCmsItemDeleteBlockMessage(2, 'slide')).toBeNull()
    for (const name of ['HeroSlideManager', 'CategoryHeroSlideManager', 'CategoryManager', 'SubcategoryManager']) {
      expect(manager(name), name).toContain('lastCmsItemDeleteBlockMessage(')
    }
  })

  it('requires cloud uploads for brand logos', () => {
    expect(read('components/MediaUpload.tsx')).toContain("usage === 'general-content'")
    expect(resolveStorefrontImageSrc('indexeddb://abc')).toBe('')
    expect(read('components/market-s/MarketSAuthorisedBrandsTrust.tsx')).not.toContain('|| brand.logoUrl')
  })
})

describe('footer quick edit', () => {
  it('hides the optional slot when its label is empty', () => {
    for (const url of ['/about', '/custom-design', '/benefits']) {
      const cms = [{ section: 'footer', title: 'Quick Links Item 5 URL', linkUrl: url }]
      expect(resolveFooterQuickEditLabel(cms, 'Quick Links Item 5', '', '')).toBe('')
      expect(prepareStorefrontFooterQuickLinks([{ label: '', url }])).toEqual([])
    }
    expect(prepareStorefrontFooterQuickLinks([{ label: 'About', url: '' }])).toEqual([])
    expect(manager('QuickEditCard')).toContain('!allowEmpty')
    expect(admin).not.toContain('leave blank to hide')
  })
})
