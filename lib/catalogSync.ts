import type { CatalogProductRecord } from '@/lib/catalogProductRecord'
import { productToCatalogRecord } from '@/lib/catalogRecordSanitize'
import type { Product } from '@/lib/store'

export function productsToCatalogRecords(products: Product[]): CatalogProductRecord[] {
  const now = new Date().toISOString()
  return products.map((p) => productToCatalogRecord(p, now))
}

function catalogSyncHeaders(): Record<string, string> {
  const secret = (process.env.NEXT_PUBLIC_CATALOG_SYNC_SECRET || '').trim()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    // Admin UI marker (route still checks same-origin + admin hint fallback).
    'x-selpic-admin-write': '1',
  }
  if (secret) {
    headers.Authorization = `Bearer ${secret}`
  }
  return headers
}

async function readServerCatalogUpdatedAt(): Promise<string> {
  const { readLocalCatalogUpdatedAt, writeLocalCatalogUpdatedAt } = await import('@/lib/catalogFreshness')
  const local = readLocalCatalogUpdatedAt()
  if (local) return local
  try {
    const res = await fetch('/api/catalog/products', {
      method: 'GET',
      headers: catalogSyncHeaders(),
      cache: 'no-store',
      credentials: 'same-origin',
    })
    if (!res.ok) return ''
    const data = (await res.json().catch(() => ({}))) as { updatedAt?: string | null }
    const updatedAt = typeof data.updatedAt === 'string' ? data.updatedAt : ''
    if (updatedAt) writeLocalCatalogUpdatedAt(updatedAt)
    return updatedAt
  } catch {
    return ''
  }
}

export async function syncCatalogToServer(products: Product[]): Promise<{ ok: boolean; status?: number }> {
  const snapshots = productsToCatalogRecords(products)
  try {
    const { writeLocalCatalogUpdatedAt } = await import('@/lib/catalogFreshness')
    const baseUpdatedAt = await readServerCatalogUpdatedAt()
    const res = await fetch('/api/catalog/products', {
      method: 'POST',
      headers: catalogSyncHeaders(),
      cache: 'no-store',
      credentials: 'same-origin',
      body: JSON.stringify({ products: snapshots, baseUpdatedAt })
    })
    const data = (await res.json().catch(() => ({}))) as { message?: string; updatedAt?: string }
    if (!res.ok) {
      console.warn('[catalog] Sync failed:', res.status, data?.message || '')
      return { ok: false, status: res.status }
    }
    if (typeof data.updatedAt === 'string' && data.updatedAt) {
      writeLocalCatalogUpdatedAt(data.updatedAt)
    }
    return { ok: true, status: res.status }
  } catch (e) {
    console.warn('[catalog] Sync error:', e)
    return { ok: false }
  }
}
