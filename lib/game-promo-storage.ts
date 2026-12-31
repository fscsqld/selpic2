import {
  GAME_LEVEL_5_REWARD,
  GAME_PROMO_GUEST_STORAGE_KEY,
  gamePromoUserStorageKey,
} from '@/lib/game-promo-constants'
import {
  GAME_REWARD_PENDING_LOGIN_KEY,
  GAME_REWARD_PENDING_LOGIN_MS,
} from '@/lib/selpicNameGameRules'

export interface GamePromoEntry {
  code: string
  date: string
  score?: number
  level?: number
  source?: string
}

function parseEntries(raw: string | null): GamePromoEntry[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((e) => e && typeof e.code === 'string') : []
  } catch {
    return []
  }
}

function writeEntries(key: string, entries: GamePromoEntry[]): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(key, JSON.stringify(entries))
}

function mergeByCode(a: GamePromoEntry[], b: GamePromoEntry[]): GamePromoEntry[] {
  const map = new Map<string, GamePromoEntry>()
  for (const entry of [...a, ...b]) {
    const prev = map.get(entry.code)
    if (!prev) {
      map.set(entry.code, entry)
      continue
    }
    const prevTime = new Date(prev.date || 0).getTime()
    const nextTime = new Date(entry.date || 0).getTime()
    if (nextTime >= prevTime) map.set(entry.code, entry)
  }
  return Array.from(map.values()).sort(
    (x, y) => new Date(y.date || 0).getTime() - new Date(x.date || 0).getTime()
  )
}

/** Move guest-earned codes onto the logged-in user key (same browser). */
export function migrateGuestGamePromoCodesToUser(userId: string): void {
  if (typeof window === 'undefined' || !userId) return

  const userKey = gamePromoUserStorageKey(userId)
  const guestEntries = parseEntries(window.localStorage.getItem(GAME_PROMO_GUEST_STORAGE_KEY))
  if (guestEntries.length === 0) return

  const userEntries = parseEntries(window.localStorage.getItem(userKey))
  const merged = mergeByCode(userEntries, guestEntries)
  writeEntries(userKey, merged)

  const remainingGuest = guestEntries.filter(
    (g) => !merged.some((m) => m.code === g.code && m.source === g.source)
  )
  if (remainingGuest.length === 0) {
    window.localStorage.removeItem(GAME_PROMO_GUEST_STORAGE_KEY)
  } else {
    writeEntries(GAME_PROMO_GUEST_STORAGE_KEY, remainingGuest)
  }
}

export function loadGamePromoEntries(userId?: string | null): GamePromoEntry[] {
  if (typeof window === 'undefined') return []

  if (userId) {
    migrateGuestGamePromoCodesToUser(userId)
    return parseEntries(window.localStorage.getItem(gamePromoUserStorageKey(userId)))
  }

  return parseEntries(window.localStorage.getItem(GAME_PROMO_GUEST_STORAGE_KEY))
}

export function getFinalLevelRewardEntries(entries: GamePromoEntry[]): GamePromoEntry[] {
  return entries.filter((e) => e.source === GAME_LEVEL_5_REWARD.source)
}

function makeGamePromoCode(): string {
  let randomCode = ''
  while (randomCode.length < 6) {
    randomCode += Math.random().toString(36).slice(2).toUpperCase().replace(/[^A-Z0-9]/g, '')
  }
  return `SELPIC-GAME-${randomCode.slice(0, 6)}`
}

export function markGameRewardPendingLogin(meta?: { score?: number; level?: number }): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(
    GAME_REWARD_PENDING_LOGIN_KEY,
    JSON.stringify({
      at: Date.now(),
      score: meta?.score ?? 0,
      level: meta?.level ?? 0,
    })
  )
}

function saveUserGamePromoEntries(userId: string, entries: GamePromoEntry[]): void {
  writeEntries(gamePromoUserStorageKey(userId), entries)
}

export function mergeGamePromoEntries(a: GamePromoEntry[], b: GamePromoEntry[]): GamePromoEntry[] {
  return mergeByCode(a, b)
}

async function lookupRegisteredGamePromo(code: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/game/promo-lookup?code=${encodeURIComponent(code)}`, {
      credentials: 'same-origin',
    })
    return res.ok
  } catch {
    return false
  }
}

async function registerLocalGamePromo(entry: GamePromoEntry): Promise<{
  ok: boolean
  revoked: boolean
  code: string
}> {
  try {
    const registerRes = await fetch('/api/game/promo-register', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: entry.code,
        source: entry.source || GAME_LEVEL_5_REWARD.source,
        score: entry.score,
        level: entry.level,
      }),
    })
    const registered = (await registerRes.json().catch(() => ({}))) as {
      code?: string
      error?: string
    }
    if (registerRes.status === 410 || registered.error === 'REVOKED') {
      return { ok: false, revoked: true, code: entry.code }
    }
    if (!registerRes.ok) return { ok: false, revoked: false, code: entry.code }
    const ownedCode =
      typeof registered.code === 'string' && registered.code.trim()
        ? registered.code.trim().toUpperCase()
        : entry.code
    return { ok: true, revoked: false, code: ownedCode }
  } catch {
    return { ok: false, revoked: false, code: entry.code }
  }
}

async function reconcileLocalGamePromoEntries(
  localEntries: GamePromoEntry[],
  wallet: GamePromoEntry[]
): Promise<GamePromoEntry[]> {
  const walletCodes = new Set(wallet.map((entry) => String(entry.code || '').toUpperCase()))
  const next: GamePromoEntry[] = [...wallet]

  for (const entry of localEntries) {
    const code = String(entry.code || '').trim().toUpperCase()
    if (!code || walletCodes.has(code)) continue
    if (entry.source && entry.source !== GAME_LEVEL_5_REWARD.source) {
      next.push(entry)
      continue
    }

    const live = await lookupRegisteredGamePromo(code)
    if (live) {
      const registered = await registerLocalGamePromo({ ...entry, code })
      if (registered.revoked) continue
      next.push({ ...entry, code: registered.code || code })
      continue
    }

    const registered = await registerLocalGamePromo({ ...entry, code })
    if (registered.revoked) continue
    if (registered.ok) next.push({ ...entry, code: registered.code || code })
    else next.push(entry)
  }

  return mergeByCode([], next)
}

export async function hydrateGamePromoWalletFromServer(userId: string): Promise<GamePromoEntry[]> {
  if (typeof window === 'undefined' || !userId) return []

  migrateGuestGamePromoCodesToUser(userId)
  const localEntries = parseEntries(window.localStorage.getItem(gamePromoUserStorageKey(userId)))

  try {
    const res = await fetch('/api/game/promo-wallet', { credentials: 'same-origin' })
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; codes?: GamePromoEntry[]; skipped?: string }
      if (!data.skipped) {
        const wallet = Array.isArray(data.codes)
          ? data.codes.filter((entry) => entry && typeof entry.code === 'string')
          : []
        const reconciled = await reconcileLocalGamePromoEntries(localEntries, wallet)
        saveUserGamePromoEntries(userId, reconciled)
        return parseEntries(window.localStorage.getItem(gamePromoUserStorageKey(userId)))
      }
    }
  } catch {
    /* keep local entries if the wallet is unavailable */
  }

  const localFinal = localEntries.find(
    (entry) => entry.source === GAME_LEVEL_5_REWARD.source && entry.code
  )
  if (localFinal?.code) {
    const registered = await registerLocalGamePromo(localFinal)
    if (registered.revoked) {
      const next = localEntries.filter((entry) => entry.code !== localFinal.code)
      saveUserGamePromoEntries(userId, next)
    } else if (registered.ok && registered.code !== localFinal.code) {
      const next = localEntries.filter((entry) => entry.source !== GAME_LEVEL_5_REWARD.source)
      next.push({ ...localFinal, code: registered.code })
      saveUserGamePromoEntries(userId, next)
    }
  }

  return parseEntries(window.localStorage.getItem(gamePromoUserStorageKey(userId)))
}

export function claimPendingGameRewardForUser(userId: string): string | null {
  if (typeof window === 'undefined' || !userId) return null

  migrateGuestGamePromoCodesToUser(userId)
  const userKey = gamePromoUserStorageKey(userId)
  const userEntries = parseEntries(window.localStorage.getItem(userKey))
  const existing = userEntries.find((entry) => entry.source === GAME_LEVEL_5_REWARD.source && entry.code)
  if (existing?.code) {
    window.localStorage.removeItem(GAME_REWARD_PENDING_LOGIN_KEY)
    return existing.code
  }

  const raw = window.localStorage.getItem(GAME_REWARD_PENDING_LOGIN_KEY)
  if (!raw) return null

  try {
    const pending = JSON.parse(raw) as { at?: number; score?: number; level?: number }
    const issuedAt = typeof pending.at === 'number' ? pending.at : 0
    if (!issuedAt || Date.now() - issuedAt > GAME_REWARD_PENDING_LOGIN_MS) {
      window.localStorage.removeItem(GAME_REWARD_PENDING_LOGIN_KEY)
      return null
    }

    const code = makeGamePromoCode()
    const entry: GamePromoEntry = {
      code,
      date: new Date().toISOString(),
      score: typeof pending.score === 'number' ? pending.score : 0,
      level: typeof pending.level === 'number' ? pending.level : 0,
      source: GAME_LEVEL_5_REWARD.source,
    }
    writeEntries(userKey, [...userEntries, entry])
    window.localStorage.setItem(
      'selpic-game-promo-pending',
      JSON.stringify({
        code,
        source: GAME_LEVEL_5_REWARD.source,
        level: entry.level,
        score: entry.score,
        timestamp: entry.date,
      })
    )
    window.localStorage.removeItem(GAME_REWARD_PENDING_LOGIN_KEY)
    return code
  } catch {
    window.localStorage.removeItem(GAME_REWARD_PENDING_LOGIN_KEY)
    return null
  }
}
