import type { CategoryItem, ContentItem, HeroSlide, HeroSliderSettings } from '@/lib/contentStore'

export type StorefrontHomeCmsSnapshot = {
  contentItems: ContentItem[]
  heroSlides: HeroSlide[]
  heroSliderSettings: HeroSliderSettings | null
  categoryItems: CategoryItem[]
}

export function hasStorefrontHomeCmsSnapshot(
  snapshot: StorefrontHomeCmsSnapshot | null | undefined
): snapshot is StorefrontHomeCmsSnapshot {
  if (!snapshot) return false
  return (
    snapshot.heroSlides.length > 0 ||
    snapshot.categoryItems.length > 0 ||
    snapshot.contentItems.length > 0
  )
}
