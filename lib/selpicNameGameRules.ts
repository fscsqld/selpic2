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
