import { describe, expect, it } from 'vitest'

import { mergeGamePromoEntries } from '@/lib/game-promo-storage'

describe('game promo wallet merge', () => {
  it('keeps one copy of the same reward code from local and server', () => {
    const merged = mergeGamePromoEntries(
      [{ code: 'SELPIC-GAME-ABC123', date: '2026-12-01T00:00:00.000Z', source: 'game_level_5' }],
      [{ code: 'SELPIC-GAME-ABC123', date: '2026-12-02T00:00:00.000Z', source: 'game_level_5', score: 120 }]
    )
    expect(merged).toHaveLength(1)
    expect(merged[0].score).toBe(120)
  })

  it('keeps a server code when the other device has an empty local list', () => {
    const merged = mergeGamePromoEntries(
      [],
      [{ code: 'SELPIC-GAME-XYZ789', date: '2026-12-30T00:00:00.000Z', source: 'game_level_5' }]
    )
    expect(merged.map((entry) => entry.code)).toEqual(['SELPIC-GAME-XYZ789'])
  })

  it('lets the server wallet replace a revoked local code', () => {
    const merged = mergeGamePromoEntries(
      [],
      [{ code: 'SELPIC-GAME-NEW111', date: '2026-12-31T00:00:00.000Z', source: 'game_level_5' }]
    )
    expect(merged.map((entry) => entry.code)).toEqual(['SELPIC-GAME-NEW111'])
  })
})
