import type { CategoryHeroSlide, CategoryItem, SubcategoryItem } from '@/lib/contentStore'
import { migrateSubcategoryLinkUrls } from '@/lib/subcategoryLinkUrl'

/** Live CMS for /stickers first HTML, so collection links exist before any client fetch. */
export type StickersHubCmsSnapshot = {
  heroSlides: CategoryHeroSlide[]
  category: { title: string; description: string; emoji: string } | null
  subcategories: SubcategoryItem[]
}

function asObjectArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value.filter((row) => row && typeof row === 'object') as T[]) : []
}

const byOrder = (a: { order?: number }, b: { order?: number }) =>
  (Number(a.order) || 0) - (Number(b.order) || 0)

export function selectStickersHubCms(
  value: Record<string, unknown> | null | undefined
): StickersHubCmsSnapshot | null {
  if (!value) return null
  const heroSlides = asObjectArray<CategoryHeroSlide>(value.categoryHeroSlides)
    .filter((slide) => slide.category === 'stickers' && slide.isActive === true)
    .sort(byOrder)
  const category = asObjectArray<CategoryItem>(value.categoryItems)
    .filter((item) => item.isActive)
    .sort(byOrder)
    .find((item) => item.linkUrl === '/stickers')
  const subcategories = migrateSubcategoryLinkUrls(
    asObjectArray<SubcategoryItem>(value.subcategoryItems).filter(
      (item) => item.category === 'stickers' && item.isActive === true
    )
  ).sort(byOrder)

  if (heroSlides.length === 0 && !category && subcategories.length === 0) return null
  return {
    heroSlides,
    category: category
      ? {
          title: String(category.title || ''),
          description: String(category.description || ''),
          emoji: String(category.emoji || ''),
        }
      : null,
    subcategories,
  }
}
