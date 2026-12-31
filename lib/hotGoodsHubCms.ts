import type { CategoryHeroSlide, CategoryItem } from '@/lib/contentStore'
import type { MarketSAuthorisedBrand } from '@/lib/marketSAuthorisedBrands'

export type HotGoodsHubCmsSnapshot = {
  heroSlides: CategoryHeroSlide[]
  categoryTitle: string
  categoryDescription: string
  /** Set by the server reader only when live CMS was read. */
  authorisedBrands?: MarketSAuthorisedBrand[]
}

function asObjectArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : []
}

/** Active Market S hub slides + category copy for first HTML. Does not read homepage hero slides. */
export function selectHotGoodsHubCms(input: {
  categoryHeroSlides?: unknown
  categoryItems?: unknown
}): HotGoodsHubCmsSnapshot {
  const heroSlides = asObjectArray(input.categoryHeroSlides)
    .filter((slide) => slide.category === 'hot-goods' && slide.isActive === true)
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)) as unknown as CategoryHeroSlide[]

  const marketS = asObjectArray(input.categoryItems).find(
    (category) => category.linkUrl === '/hot-goods' || category.title === 'Market S'
  ) as CategoryItem | undefined

  return {
    heroSlides,
    categoryTitle: String(marketS?.title || '').trim() || 'Market S',
    categoryDescription: String(marketS?.description || '').trim(),
  }
}
