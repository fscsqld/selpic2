import { describe, expect, it } from 'vitest'
import {
  HOW_IT_WORKS_SUBTITLE,
  MARKET_S_NO_RESULTS_MESSAGE,
  MARKET_S_SEARCH_PLACEHOLDER,
  migrateMarketSNamingContentItems,
} from './marketSNamingCopy'

describe('migrateMarketSNamingContentItems', () => {
  it('rewrites stale hot-goods search and How It Works copy', () => {
    const migrated = migrateMarketSNamingContentItems([
      { title: 'Search Placeholder', content: 'Search hot goods...' },
      { title: 'No Results Message', content: 'No hot goods found matching your search criteria.' },
      {
        title: 'How It Works Subtitle',
        content:
          'Explore curated Korean sheet & hydrogel masks (singles, duos & value packs) or choose a waterproof name sticker template.',
      },
      { title: 'How It Works Title', content: 'How It Works' },
    ])

    expect(migrated[0].content).toBe(MARKET_S_SEARCH_PLACEHOLDER)
    expect(migrated[1].content).toBe(MARKET_S_NO_RESULTS_MESSAGE)
    expect(migrated[2].content).toBe(HOW_IT_WORKS_SUBTITLE)
    expect(migrated[3].content).toBe('How It Works')
  })

  it('leaves custom owner copy unchanged', () => {
    const migrated = migrateMarketSNamingContentItems([
      { title: 'Search Placeholder', content: 'Find masks and packs...' },
      { title: 'How It Works Subtitle', content: 'Owner custom subtitle' },
    ])
    expect(migrated[0].content).toBe('Find masks and packs...')
    expect(migrated[1].content).toBe('Owner custom subtitle')
  })
})
