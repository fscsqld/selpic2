/**
 * Customer-facing Market S naming: keep URL `/hot-goods`, show "Market S" in UI.
 * Migrates known stale "hot goods" / long How It Works CMS strings on hydrate + home SSR.
 */

export const MARKET_S_SEARCH_PLACEHOLDER = 'Search Market S...'
export const MARKET_S_NO_RESULTS_MESSAGE =
  'No Market S products found matching your search criteria.'
export const HOW_IT_WORKS_SUBTITLE =
  'Browse Market S masks or customise waterproof name stickers — shipped from Brisbane.'

const LEGACY_SEARCH_PLACEHOLDERS = new Set([
  'Search hot goods...',
  'Search Hot Goods...',
  'Search trending items...',
])

const LEGACY_NO_RESULTS = new Set([
  'No hot goods found matching your search criteria.',
  'No Hot Goods found matching your search criteria.',
])

const LEGACY_HOW_IT_WORKS_SUBTITLES = new Set([
  'Explore curated Korean sheet & hydrogel masks (singles, duos & value packs) or choose a waterproof name sticker template.',
])

type ContentRow = {
  title?: string | null
  content?: string | null
}

export function migrateMarketSNamingContentItems<T extends ContentRow>(items: T[]): T[] {
  if (!Array.isArray(items) || items.length === 0) return items

  return items.map((item) => {
    const title = String(item.title || '').trim()
    const content = String(item.content || '')

    if (title === 'Search Placeholder' && LEGACY_SEARCH_PLACEHOLDERS.has(content)) {
      return { ...item, content: MARKET_S_SEARCH_PLACEHOLDER }
    }
    if (title === 'No Results Message' && LEGACY_NO_RESULTS.has(content)) {
      return { ...item, content: MARKET_S_NO_RESULTS_MESSAGE }
    }
    if (
      (title === 'How It Works Subtitle' || title === 'How It Works 부제목') &&
      LEGACY_HOW_IT_WORKS_SUBTITLES.has(content)
    ) {
      return { ...item, content: HOW_IT_WORKS_SUBTITLE }
    }
    return item
  })
}
