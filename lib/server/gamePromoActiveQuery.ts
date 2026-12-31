import 'server-only'

export function isGamePromoRevoked(row: { revoked_at?: unknown } | null | undefined): boolean {
  return typeof row?.revoked_at === 'string' && row.revoked_at.trim().length > 0
}
