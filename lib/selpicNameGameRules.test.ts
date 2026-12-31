import { describe, expect, it } from 'vitest'

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  NAME_LETTER_TILE_FILLS,
  NAME_MATCH_CANVAS_WIDTH,
  NAME_MATCH_NEXT_PREVIEW_SIZE,
  NAME_MATCH_RESERVED_TILE_FILLS,
  isNameClearBonusReady,
  lettersFromEnglishName,
  nameLetterTileAppearance,
  nameMatchNextPreviewLayout,
  nameMatchWellBounds,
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

  it('gives each alphabet letter a stable tile color and keeps EMMA letters distinct', () => {
    const fills = Object.values(NAME_LETTER_TILE_FILLS)
    expect(Object.keys(NAME_LETTER_TILE_FILLS)).toHaveLength(26)
    expect(new Set(fills).size).toBe(26)
    for (const reserved of NAME_MATCH_RESERVED_TILE_FILLS) {
      expect(fills).not.toContain(reserved)
    }
    expect(nameLetterTileAppearance('e').fill).toBe(nameLetterTileAppearance('E').fill)
    expect(nameLetterTileAppearance('E').fill).not.toBe(nameLetterTileAppearance('M').fill)
    expect(nameLetterTileAppearance('M').fill).not.toBe(nameLetterTileAppearance('A').fill)
    const emmaFills = uniqueLettersFromEnglishName('Emma').map((letter) => nameLetterTileAppearance(letter).fill)
    expect(new Set(emmaFills).size).toBe(3)
    const selpicFills = uniqueLettersFromEnglishName('').map((letter) => nameLetterTileAppearance(letter).fill)
    expect(new Set(selpicFills).size).toBe(6)
    expect(nameLetterTileAppearance('C').text).toBe('#111827')
    const storefrontRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
    const gameJs = readFileSync(join(storefrontRoot, 'public/custom-game/game.js'), 'utf8')
    for (const [letter, fill] of Object.entries(NAME_LETTER_TILE_FILLS)) {
      expect(gameJs).toContain(`${letter}: '${fill}'`)
    }
  })

  it('keeps the next-block preview in the top-right gutter outside the falling well', () => {
    const well = nameMatchWellBounds()
    const preview = nameMatchNextPreviewLayout()
    expect(well.gutterWidth).toBe(120)
    expect(preview.size).toBe(NAME_MATCH_NEXT_PREVIEW_SIZE)
    expect(preview.size).toBeGreaterThan(28)
    expect(preview.x).toBeGreaterThanOrEqual(well.right)
    expect(preview.x + preview.size).toBeLessThanOrEqual(NAME_MATCH_CANVAS_WIDTH)
    expect(preview.y).toBeGreaterThan(well.top)
    expect(preview.y + preview.size).toBeLessThan(120)
    const storefrontRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
    const gameJs = readFileSync(join(storefrontRoot, 'public/custom-game/game.js'), 'utf8')
    const html = readFileSync(join(storefrontRoot, 'public/custom-game/index.html'), 'utf8')
    expect(gameJs).toContain('function drawNextBlockPreview')
    expect(gameJs).toContain('NAME_MATCH_NEXT_PREVIEW_SIZE')
    expect(html).not.toContain('hud-label">Next')
    expect(html).toContain('id="nextBlockValue"')
  })

  it('starts with fewer obstacle blocks and never exceeds 25%', () => {
    expect(obstacleChanceForLevel(1)).toBe(0.15)
    expect(obstacleChanceForLevel(3)).toBe(0.25)
    const level1 = spawnWeightsForLevel(1)
    expect(level1.english + level1.selpic + level1.obstacle).toBeCloseTo(1)
  })
})
