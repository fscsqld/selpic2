import { describe, expect, it } from 'vitest'

import {
  filterGamePromoAdminRows,
  gamePromoAdminRowIsUnused,
  normalizeGamePromoAdminQuery,
} from './gamePromoAdminList'

const rows = [
  {
    id: '1',
    code: 'SELPIC-GAME-VSMEJ8',
    source: 'game_level_5',
    score: 3176,
    level: 3,
    created_at: '2026-12-31T08:20:37.292Z',
    usageCount: 0,
    usageKnown: true,
  },
  {
    id: '2',
    code: 'SELPIC-GAME-USED01',
    source: 'game_level_5',
    score: 10,
    level: 3,
    created_at: '2026-12-30T08:20:37.292Z',
    usageCount: 1,
    usageKnown: true,
  },
]

describe('game promo admin list helpers', () => {
  it('filters reward codes by a partial search', () => {
    expect(filterGamePromoAdminRows(rows, 'vsme').map((row) => row.code)).toEqual(['SELPIC-GAME-VSMEJ8'])
    expect(normalizeGamePromoAdminQuery(' selpic-game-vsme!! ')).toBe('SELPIC-GAME-VSME')
  })

  it('allows delete only when usage is known and unused', () => {
    expect(gamePromoAdminRowIsUnused(rows[0])).toBe(true)
    expect(gamePromoAdminRowIsUnused(rows[1])).toBe(false)
    expect(gamePromoAdminRowIsUnused({ usageCount: 0, usageKnown: false })).toBe(false)
  })
})
