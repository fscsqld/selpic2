export type GamePromoAdminRow = {
  id: string
  code: string
  source: string
  score: number | null
  level: number | null
  client_ip?: string | null
  created_at: string
  signedIn?: boolean
  usageCount?: number
  usageKnown?: boolean
}

export function normalizeGamePromoAdminQuery(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32)
}

export function filterGamePromoAdminRows(
  rows: GamePromoAdminRow[],
  queryRaw: unknown
): GamePromoAdminRow[] {
  const query = normalizeGamePromoAdminQuery(queryRaw)
  if (!query) return rows
  return rows.filter((row) => String(row.code || '').toUpperCase().includes(query))
}

export function gamePromoAdminRowIsUnused(row: Pick<GamePromoAdminRow, 'usageCount' | 'usageKnown'>): boolean {
  if (row.usageKnown === false) return false
  return (Number(row.usageCount) || 0) <= 0
}

export function gamePromoMissingRevokedColumn(message: unknown): boolean {
  const msg = String(message || '').toLowerCase()
  return msg.includes('revoked_at')
}
