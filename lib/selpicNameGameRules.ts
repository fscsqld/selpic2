/** Shared SELPIC name-match rules for tests and storefront copy. Game runtime mirrors these values. */

export const NAME_GAME_MAX_LEVEL = 3
export const NAME_GAME_EXPLOSIONS_PER_LEVEL = 6
export const NAME_GAME_DEFAULT_ENGLISH_LETTERS = ['S', 'E', 'L', 'P', 'I', 'C'] as const
export const GAME_REWARD_PENDING_LOGIN_KEY = 'selpic-game-reward-pending-login'
export const GAME_REWARD_PENDING_LOGIN_MS = 30 * 60 * 1000

export const NAME_CLEAR_BONUS_MIN_UNIQUE_LETTERS = 2

export function lettersFromEnglishName(name: string | null | undefined): string[] {
  const letters = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .split('')
    .filter(Boolean)
  return letters.length > 0 ? letters : [...NAME_GAME_DEFAULT_ENGLISH_LETTERS]
}

export function uniqueLettersFromEnglishName(name: string | null | undefined): string[] {
  const seen = new Set<string>()
  const unique: string[] = []
  for (const letter of lettersFromEnglishName(name)) {
    if (seen.has(letter)) continue
    seen.add(letter)
    unique.push(letter)
  }
  return unique
}

export function isNameClearBonusReady(
  uniqueLetters: string[],
  collected: Record<string, boolean>
): boolean {
  if (uniqueLetters.length < NAME_CLEAR_BONUS_MIN_UNIQUE_LETTERS) return false
  return uniqueLetters.every((letter) => collected[letter])
}

export function obstacleChanceForLevel(level: number): number {
  if (level <= 1) return 0.15
  if (level === 2) return 0.2
  return 0.25
}

export function spawnWeightsForLevel(level: number) {
  const obstacle = obstacleChanceForLevel(level)
  const selpic = 0.1
  const english = Math.max(0, 1 - obstacle - selpic)
  return { english, selpic, obstacle }
}

/** Stable whole-tile colors keyed by A–Z. SP purple and obstacle gray stay reserved. */
export const NAME_LETTER_TILE_FILLS: Record<string, string> = {
  A: '#ef4444',
  B: '#f97316',
  C: '#fde047',
  D: '#84cc16',
  E: '#22c55e',
  F: '#14b8a6',
  G: '#06b6d4',
  H: '#0ea5e9',
  I: '#2563eb',
  J: '#4f46e5',
  K: '#c026d3',
  L: '#db2777',
  M: '#ca8a04',
  N: '#d97706',
  O: '#65a30d',
  P: '#0f766e',
  Q: '#0369a1',
  R: '#1e3a8a',
  S: '#be123c',
  T: '#c2410c',
  U: '#a16207',
  V: '#4d7c0f',
  W: '#155e75',
  X: '#9d174d',
  Y: '#b45309',
  Z: '#7f1d1d',
}

export const NAME_MATCH_RESERVED_TILE_FILLS = ['#7c3aed', '#a855f7', '#475569', '#64748b'] as const

function hexLuminance(hex: string): number {
  const raw = String(hex || '').replace('#', '')
  if (raw.length !== 6) return 0
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000
}

/** Canvas well is centered; next preview sits in the top-right gutter. Keep in sync with public/custom-game/game.js. */
export const NAME_MATCH_CANVAS_WIDTH = 500
export const NAME_MATCH_CANVAS_HEIGHT = 400
export const NAME_MATCH_COLS = 10
export const NAME_MATCH_CELL_SIZE = 26
export const NAME_MATCH_GRID_TOP_OFFSET = 5
export const NAME_MATCH_NEXT_PREVIEW_SIZE = 52

export function nameMatchWellBounds() {
  const wellWidth = NAME_MATCH_COLS * NAME_MATCH_CELL_SIZE
  const left = (NAME_MATCH_CANVAS_WIDTH - wellWidth) / 2
  return {
    left,
    right: left + wellWidth,
    top: NAME_MATCH_GRID_TOP_OFFSET,
    gutterWidth: NAME_MATCH_CANVAS_WIDTH - (left + wellWidth),
  }
}

export function nameMatchNextPreviewLayout() {
  const well = nameMatchWellBounds()
  const size = Math.min(NAME_MATCH_NEXT_PREVIEW_SIZE, well.gutterWidth - 16)
  const x = well.right + (well.gutterWidth - size) / 2
  const labelY = NAME_MATCH_GRID_TOP_OFFSET + 12
  const y = labelY + 10
  return {
    x,
    y,
    size,
    wellRight: well.right,
    labelX: x + size / 2,
    labelY,
  }
}

export function nameLetterTileAppearance(letter: string | null | undefined): { fill: string; text: string } {
  const key = String(letter || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 1)
  const fill = NAME_LETTER_TILE_FILLS[key] || NAME_LETTER_TILE_FILLS.A
  return {
    fill,
    text: hexLuminance(fill) >= 160 ? '#111827' : '#ffffff',
  }
}
