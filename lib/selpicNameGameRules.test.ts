import { describe, expect, it } from 'vitest'

import {
  isNameClearBonusReady,
  lettersFromEnglishName,
  obstacleChanceForLevel,
  spawnWeightsForLevel,
  uniqueLettersFromEnglishName,
} from '@/lib/selpicNameGameRules'

describe('selpic name game rules', () => {
  it('splits English names into letters and falls back to SELPIC', () => {
    expect(lettersFromEnglishName('Emma')).toEqual(['E', 'M', 'M', 'A'])
    expect(lettersFromEnglishName('Your Name')).toEqual(['Y', 'O', 'U', 'R', 'N', 'A', 'M', 'E'])
    expect(lettersFromEnglishName('')).toEqual(['S', 'E', 'L', 'P', 'I', 'C'])
  })

  it('tracks unique name letters and waits until every unique letter is matched', () => {
    expect(uniqueLettersFromEnglishName('Emma')).toEqual(['E', 'M', 'A'])
    expect(uniqueLettersFromEnglishName('')).toEqual(['S', 'E', 'L', 'P', 'I', 'C'])
    expect(isNameClearBonusReady(['E', 'M', 'A'], { E: true, M: true })).toBe(false)
    expect(isNameClearBonusReady(['E', 'M', 'A'], { E: true, M: true, A: true })).toBe(true)
    expect(isNameClearBonusReady(['A'], { A: true })).toBe(false)
  })

  it('starts with fewer obstacle blocks and never exceeds 25%', () => {
    expect(obstacleChanceForLevel(1)).toBe(0.15)
    expect(obstacleChanceForLevel(3)).toBe(0.25)
    const level1 = spawnWeightsForLevel(1)
    expect(level1.english + level1.selpic + level1.obstacle).toBeCloseTo(1)
  })
})
