import { describe, expect, it } from 'vitest'
import { selectHotGoodsHubCms } from './hotGoodsHubCms'

describe('selectHotGoodsHubCms', () => {
  it('uses the active Market S slide title and ignores homepage slides', () => {
    const snapshot = selectHotGoodsHubCms({
      categoryHeroSlides: [
        {
          id: 'home',
          category: 'stickers',
          type: 'image',
          src: '/stickers.webp',
          title: 'Bright Names for Bright Days',
          order: 1,
          isActive: true,
        },
        {
          id: 'market-s',
          category: 'hot-goods',
          type: 'image',
          src: '/market-s.webp',
          title: ' Pure K-Beauty & Family Gifts',
          subtitle: 'From Everyday Home Spa Relief',
          order: 1,
          isActive: true,
        },
        {
          id: 'inactive',
          category: 'hot-goods',
          type: 'image',
          src: '/old.webp',
          title: 'Old Market S',
          order: 0,
          isActive: false,
        },
      ],
      categoryItems: [
        { title: 'Market S', description: 'K-Beauty & Family Gifts', linkUrl: '/hot-goods' },
      ],
    })

    expect(snapshot.heroSlides).toHaveLength(1)
    expect(snapshot.heroSlides[0]?.title).toBe(' Pure K-Beauty & Family Gifts')
    expect(snapshot.categoryTitle).toBe('Market S')
  })

  it('falls back to Market S when CMS rows are missing', () => {
    expect(selectHotGoodsHubCms({})).toEqual({
      heroSlides: [],
      categoryTitle: 'Market S',
      categoryDescription: '',
    })
  })
})
