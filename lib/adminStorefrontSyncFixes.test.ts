import { readFileSync } from 'fs'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Product } from '@/lib/store'
import {
  adminEffectiveInStock,
  bundleStockError,
  catalogSyncNotice,
  customizationOptionsAdminNote,
  derivedStickerGrid,
  needsZeroStockWarning,
  stickerDimsForSizeChange,
} from './adminProductForm'
import {
  ADMIN_UNSUPPORTED_CONTROLS,
  adminCommunityFallbackState,
  adminCommunityWriteBlock,
} from './adminUnsupportedControls'
import { catalogProductsSignature } from './catalogFreshness'
import { catalogImagePersistError, productToCatalogRecord } from './catalogRecordSanitize'
import {
  applyPublicFundraisingRates,
  loadPublicFundraisingRates,
  mergeFundraisingGlobalDefaults,
  toPublicFundraisingRates,
} from './fundraising/publicRates'
import { DEFAULT_FUNDRAISING_SETTINGS } from './fundraising/types'
import { resolveStorefrontFallbackImage } from './mediaGalleryLocal'
import {
  adoptPendingMediaEdits,
  detectMediaStoreRestore,
  emptyMediaSyncState,
  hasPendingMediaChanges,
  isMediaVersionConflict,
  markMediaDeleted,
  markMediaDirty,
  mediaStateAfterPush,
  mergeAdminGalleryMedia,
  mergeMediaSnapshots,
  readMediaSyncState,
  videoThumbnailSeekTime,
  writeMediaSyncState,
  type MediaSyncState,
} from './mediaMerge'
import { getMixedLabelsNameMaxLength, MIXED_LABELS_STOREFRONT_NAME_MAX } from './mixedLabelsProduct'
import { limitedEditionNote } from './productCardMerchBadges'
import { fallbackImageAfterEdit, isProductVideoUrl } from './productPrimaryImage'
import { resolveStickerSheetLayout } from './stickerSheetLayout'

const fakeStore = vi.hoisted(() => {
  const state = { mediaFiles: [] as any[] }
  return {
    getState: () => state,
    setState: (patch: any) => {
      Object.assign(state, patch)
      const sync = JSON.parse(localStorage.getItem('selpic-media-sync-state') || '{}')
      localStorage.setItem(
        'media-store',
        JSON.stringify({ state: { syncStamp: sync.stamp, mediaFiles: state.mediaFiles } })
      )
    },
  }
})
vi.mock('@/lib/mediaStore', () => ({ useMediaStore: fakeStore }))

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const NOW = '2026-12-31T00:00:00.000Z'
const LATER = '2026-12-31T01:00:00.000Z'
const product = (o: Partial<Product>) =>
  ({ id: 'p1', name: 'P', description: '', price: 10, category: 'Stickers', image: '', inStock: true, ...o }) as Product

function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
  }
}

describe('admin stock status', () => {
  it('matches catalog sync for numeric and legacy stock', () => {
    for (const o of [
      { inStock: false, stockQuantity: 5 },
      { inStock: true, stockQuantity: 0 },
      { inStock: true, stockQuantity: -2 },
      { inStock: true },
      { inStock: false },
    ]) {
      const p = product(o)
      expect(adminEffectiveInStock(p)).toBe(productToCatalogRecord(p, NOW).inStock)
    }
  })

  it('warns only for new products with zero stock', () => {
    expect(needsZeroStockWarning({ stockQuantity: 0 }, true)).toBe(true)
    expect(needsZeroStockWarning({ stockQuantity: 0 }, false)).toBe(false)
    expect(needsZeroStockWarning({ stockQuantity: 3 }, true)).toBe(false)
    expect(needsZeroStockWarning({ inStock: true }, true)).toBe(false)
    expect(needsZeroStockWarning({ stockQuantity: 0, category: 'HotGoods', salesMode: 'coming_soon' }, true)).toBe(false)
  })

  it('requires bundle stock of at least 1', () => {
    expect(bundleStockError(0)).toBeTruthy()
    expect(bundleStockError(undefined)).toBeTruthy()
    expect(bundleStockError(1)).toBeNull()
  })
})

describe('product images', () => {
  const main = 'https://cdn.example.com/a.webp'
  const fb = 'https://cdn.example.com/b.webp'

  it('rejects data URLs and uploads to cloud storage', () => {
    expect(catalogImagePersistError('data:image/png;base64,AAA')).toBeTruthy()
    const uploader = src('components/ProductImageUpload.tsx')
    expect(uploader).toContain('uploadToSelpicContents')
    expect(uploader).not.toContain('readAsDataURL')
  })

  it('drops a stale fallback when the main image is replaced', () => {
    const before = { image: fb, fallbackImage: fb }
    const fallbackImage = fallbackImageAfterEdit(before, { image: main, fallbackImage: fb })
    expect(fallbackImage).toBe('')
    expect(productToCatalogRecord(product({ image: main, fallbackImage }), NOW).image).toBe(main)
    expect(resolveStorefrontFallbackImage('p1', fallbackImage, main)).toBe(main)
    expect(src('lib/store.ts')).toContain('fallbackImageAfterEdit(existing, sanitized)')
  })

  it('keeps the fallback when the main image is untouched, cleared, a video, or the fallback changed too', () => {
    const before = { image: main, fallbackImage: fb }
    for (const image of [main, '', 'https://cdn.example.com/v.mp4', 'data:image/png;base64,AAA']) {
      expect(fallbackImageAfterEdit(before, { image, fallbackImage: fb })).toBe(fb)
    }
    const other = 'https://cdn.example.com/c.webp'
    expect(fallbackImageAfterEdit(before, { image: other, fallbackImage: main })).toBe(main)
  })

  it('uses the fallback for video, missing or non-persistable main media', () => {
    for (const image of ['https://cdn.example.com/v.MP4?x=1', '', 'data:image/png;base64,AAA', 'indexeddb://x']) {
      expect(productToCatalogRecord(product({ image, fallbackImage: fb }), NOW).image).toBe(fb)
    }
    expect(isProductVideoUrl('/media/clip.webm')).toBe(true)
    expect(fallbackImageAfterEdit({ image: main }, { image: fb })).toBeUndefined()
  })
})

describe('media merge', () => {
  type Row = { id: string; name?: string; productId?: string; order?: number; url?: string }
  const st = (o: Partial<MediaSyncState> = {}): MediaSyncState => ({ ...emptyMediaSyncState(), ...o })
  const merge = (local: Row[], remote: Row[], state = st(), remoteVersion = NOW) =>
    mergeMediaSnapshots({ local, remote, remoteVersion, state })

  it('includes server-only rows and prefers remote fields', () => {
    expect(merge([{ id: 'a', productId: 'old' }], [{ id: 'a' }, { id: 'b' }])).toEqual([{ id: 'a' }, { id: 'b' }])
  })

  it('keeps unsent local edits and uploads', () => {
    const out = merge([{ id: 'a', name: 'mine' }, { id: 'n' }], [{ id: 'a', name: 'theirs' }], st({ dirty: { a: '1', n: '1' } }))
    expect(out).toEqual([{ id: 'a', name: 'mine' }, { id: 'n' }])
  })

  it('does not resurrect deleted rows', () => {
    expect(merge([], [{ id: 'a' }], st({ deleted: ['a'] }))).toEqual([])
    expect(merge([{ id: 'a' }], [], st({ known: ['a'] }))).toEqual([])
    expect(merge([{ id: 'a' }], [], st({ known: ['a'], dirty: { a: '1' } }))).toEqual([])
    expect(
      mergeMediaSnapshots({ local: [], remote: [{ id: 'a' }], remoteVersion: NOW, state: st(), isSuppressed: () => true })
    ).toEqual([])
  })

  it('never drops rows for an unversioned empty snapshot', () => {
    expect(merge([{ id: 'a' }], [], st({ known: ['a'] }), '')).toEqual([{ id: 'a' }])
  })

  it('keeps a full local data URL that the server truncated', () => {
    const url = 'data:image/png;base64,' + 'A'.repeat(3000)
    expect(merge([{ id: 'a', url }], [{ id: 'a', url: url.slice(0, 2000) }])[0].url).toBe(url)
  })

  it('keeps edits made during a push dirty', () => {
    const after = mediaStateAfterPush(st({ dirty: { a: '1', b: '2' } }), st({ dirty: { a: '1', b: '1' } }), ['a', 'b'], NOW)
    expect(after.dirty).toEqual({ b: '2' })
    expect(hasPendingMediaChanges(st({ known: ['a'], deleted: ['a'] }))).toBe(true)
    expect(hasPendingMediaChanges(st({ known: [], deleted: ['a'] }))).toBe(false)
  })

  it('adopts pending edits from another tab', () => {
    expect(adoptPendingMediaEdits<Row>([{ id: 'a' }], [{ id: 'a', productId: 'p' }, { id: 'n' }], st({ dirty: { a: '1', n: '1' } }))).toEqual([
      { id: 'n' },
      { id: 'a', productId: 'p' },
    ])
  })

  it('checks versions only when a base is sent', () => {
    expect(isMediaVersionConflict(undefined, NOW)).toBe(false)
    expect(isMediaVersionConflict(NOW, NOW)).toBe(false)
    expect(isMediaVersionConflict(NOW, LATER)).toBe(true)
  })

  describe('admin gallery', () => {
    const g = (local: Row[], remote: Row[], state: MediaSyncState, remoteVersion: string, elsewhere: string[] = []) =>
      mergeAdminGalleryMedia({ local, remote, remoteVersion, state, linkedElsewhere: new Set(elsewhere) })

    it('follows a newer server snapshot', () => {
      const out = g([{ id: 'a', order: 0 }, { id: 'gone' }], [{ id: 'a', order: 5 }, { id: 'b', order: 1 }], st({ known: ['a', 'gone'], version: NOW }), LATER)
      expect(out).toEqual([{ id: 'b', order: 1 }, { id: 'a', order: 5 }])
    })

    it('ignores a stale cached snapshot and unsent unlinks', () => {
      const state = st({ known: ['a', 'b'], version: LATER, deleted: ['c'] })
      expect(g([{ id: 'a' }], [{ id: 'b' }, { id: 'c' }], state, NOW, ['b'])).toEqual([{ id: 'a' }])
      expect(g([], [{ id: 'b' }], st({ dirty: { b: '1' } }), NOW, ['b'])).toEqual([])
    })
  })
})

describe('media sync scheduler', () => {
  let server: { updatedAt: string; mediaFiles: any[] }
  let conflicts = 0
  const row = (id: string, extra = {}) => ({ id, name: id, type: 'image', url: `https://x/${id}`, size: 1, uploadedAt: NOW, category: 'c', tags: [], ...extra })

  beforeEach(() => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('sessionStorage', memoryStorage())
    fakeStore.getState().mediaFiles = []
    conflicts = 0
    server = { updatedAt: NOW, mediaFiles: [] }
    vi.stubGlobal('fetch', async (_url: string, init: any) => {
      if (init?.method !== 'POST') return new Response(JSON.stringify({ success: true, ...server }))
      const body = JSON.parse(init.body)
      if (conflicts > 0) {
        conflicts--
        server = { updatedAt: LATER, mediaFiles: [...server.mediaFiles, row('raced')] }
      }
      if (isMediaVersionConflict(body.baseUpdatedAt, server.updatedAt)) return new Response('{}', { status: 409 })
      server = { updatedAt: '2026-12-31T02:00:00.000Z', mediaFiles: body.mediaFiles }
      return new Response(JSON.stringify({ success: true, updatedAt: server.updatedAt }))
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('pushes merged rows, retries conflicts and honours deletes', async () => {
    const { syncMediaToServerNow, pullMediaFromServer } = await import('./mediaSyncScheduler')
    server.mediaFiles = [row('a'), row('b'), row('other')]
    fakeStore.setState({ mediaFiles: [row('a', { productId: 'p' })] })
    markMediaDirty(['a'])
    markMediaDeleted(['b'])
    conflicts = 1
    expect((await syncMediaToServerNow(3)).ok).toBe(true)
    expect(server.mediaFiles.map((f) => f.id)).toEqual(['a', 'other', 'raced'])
    expect(server.mediaFiles[0].productId).toBe('p')
    expect(hasPendingMediaChanges()).toBe(false)

    server = { updatedAt: '2026-12-31T03:00:00.000Z', mediaFiles: [row('a')] }
    expect(await pullMediaFromServer()).toBe(true)
    expect(fakeStore.getState().mediaFiles.map((f) => f.id)).toEqual(['a'])
    expect(fakeStore.getState().mediaFiles[0].productId).toBeUndefined()
  })

  it('refuses to push over a failed server read', async () => {
    const { syncMediaToServerNow } = await import('./mediaSyncScheduler')
    writeMediaSyncState({ ...emptyMediaSyncState(), known: ['a'], version: NOW })
    fakeStore.setState({ mediaFiles: [row('a')] })
    server = { updatedAt: '', mediaFiles: [] }
    expect((await syncMediaToServerNow(1)).ok).toBe(false)
    expect(server.mediaFiles).toEqual([])
  })

  it('treats a replaced media-store as a backup restore', () => {
    writeMediaSyncState({ ...emptyMediaSyncState(), known: ['a'], deleted: ['z'], stamp: 's1' })
    detectMediaStoreRestore('s1', ['a'])
    expect(readMediaSyncState().dirty).toEqual({})
    detectMediaStoreRestore(undefined, ['z'])
    expect(Object.keys(readMediaSyncState().dirty)).toEqual(['z'])
    expect(readMediaSyncState().deleted).toEqual([])
  })
})

describe('fundraising settings', () => {
  const full = { ...DEFAULT_FUNDRAISING_SETTINGS, donationRate: 20, parentDisplayRate: 7, partnershipTermMonths: 6, outreachCollectFeedAuthHeader: 'secret' }

  it('exposes only public rates and term', () => {
    expect(toPublicFundraisingRates(full)).toEqual({ parentDisplayRate: 7, donationRate: 20, partnershipTermMonths: 6 })
  })

  it('falls back to defaults on error, timeout or bad values', async () => {
    const defaults = { parentDisplayRate: 5, donationRate: 15, partnershipTermMonths: 12 }
    expect(await loadPublicFundraisingRates(() => Promise.reject(new Error('x')))).toEqual(defaults)
    expect(await loadPublicFundraisingRates(() => new Promise(() => {}), 5)).toEqual(defaults)
    expect(toPublicFundraisingRates({ donationRate: 500, parentDisplayRate: null as any, partnershipTermMonths: 0 })).toEqual(defaults)
  })

  it('applies values to FAQ copy', () => {
    const text = 'run in 12-month terms, extend another year (e.g. 5% OFF)'
    expect(applyPublicFundraisingRates(text, toPublicFundraisingRates(null))).toBe(text)
    expect(applyPublicFundraisingRates(text, toPublicFundraisingRates(full))).toBe(
      'run in 6-month terms, extend for another 6 months (e.g. 7% OFF)'
    )
  })

  it('merges only global defaults over server settings', () => {
    const r = mergeFundraisingGlobalDefaults(full, { donationRate: 18, outreachCollectFeedAuthHeader: 'stale' })
    expect(r.ok && r.settings.donationRate).toBe(18)
    expect(r.ok && r.settings.outreachCollectFeedAuthHeader).toBe('secret')
    expect(mergeFundraisingGlobalDefaults(full, { partnershipTermMonths: 0 }).ok).toBe(false)
  })
})

describe('admin controls and notices', () => {
  it('blocks community writes until loaded and in production fallback', () => {
    expect(adminCommunityWriteBlock('loading')).toBeTruthy()
    expect(adminCommunityWriteBlock(adminCommunityFallbackState('production'))).toBeTruthy()
    expect(adminCommunityWriteBlock(adminCommunityFallbackState('development'))).toBeNull()
    expect(adminCommunityWriteBlock('remote')).toBeNull()
  })

  it('keeps unsupported controls hidden', () => {
    expect(Object.values(ADMIN_UNSUPPORTED_CONTROLS).every((v) => v === false)).toBe(true)
  })

  it('reports sync failures', () => {
    expect(catalogSyncNotice({ ok: true }, 'Done')).toEqual({ type: 'success', message: 'Done' })
    expect(catalogSyncNotice({ ok: false, status: 409 }, 'Done').message).toContain('updated elsewhere')
    expect(catalogSyncNotice({ ok: false }, 'Done').type).toBe('error')
  })

  it('explains customization options per category', () => {
    expect(customizationOptionsAdminNote('Stickers')).toContain('not shown to customers')
    expect(customizationOptionsAdminNote('Stamps')).toContain('Customize button')
  })
})

describe('storefront product fields', () => {
  it('shows limited edition text only when enabled', () => {
    expect(limitedEditionNote({ isLimitedEdition: true, limitedEditionText: ' Only 50 ' })).toBe('Only 50')
    expect(limitedEditionNote({ isLimitedEdition: false, limitedEditionText: 'x' })).toBe('')
    expect(limitedEditionNote({ isLimitedEdition: true })).toBe('')
    expect(limitedEditionNote(null)).toBe('')
  })

  it('maps Market S merch flags', () => {
    const s = src('app/hot-goods/HotGoodsClient.tsx')
    expect(s).toContain('isLimitedEdition: !!product.isLimitedEdition')
    expect(s).toContain('hasDetailPage: product.hasDetailPage !== false')
  })

  it('detects preorder sold count changes', () => {
    const p = { id: 'a', updatedAt: NOW, price: 1, inStock: true }
    expect(catalogProductsSignature([p])).toBe(catalogProductsSignature([{ ...p, preorderSoldCount: 0 }]))
    expect(catalogProductsSignature([p])).not.toBe(catalogProductsSignature([{ ...p, preorderSoldCount: 2 }]))
  })
})

describe('sticker form fields', () => {
  it('derives the same grid the storefront uses', () => {
    const p = { subcategory: 'Premium', stickerWidthMm: 30, stickerHeightMm: 13, stickerCols: 9, stickerRows: 9 }
    const layout = resolveStickerSheetLayout(p)
    expect(derivedStickerGrid(p)).toEqual({ stickerCols: layout.cols, stickerRows: layout.rows })
    expect(derivedStickerGrid({ stickerWidthMm: 30 })).toBeNull()
  })

  it('replaces stale dimensions when size changes', () => {
    const p = { size: 'Small', subcategory: 'Basic', stickerWidthMm: 22, stickerHeightMm: 9, stickerCols: 4, stickerRows: 12 }
    const next = { ...p, size: 'Large', ...stickerDimsForSizeChange(p, 'Large') }
    expect(resolveStickerSheetLayout(next).widthMm).toBe(46)
    expect(stickerDimsForSizeChange({ size: 'Small' }, 'Large')).toEqual({})
    expect(stickerDimsForSizeChange(p, 'Small')).toEqual({})
  })

  it('caps mixed label name length', () => {
    expect(getMixedLabelsNameMaxLength({ mixedLabelsNameMaxLength: 20 })).toBe(MIXED_LABELS_STOREFRONT_NAME_MAX)
    expect(getMixedLabelsNameMaxLength({ mixedLabelsNameMaxLength: 4 })).toBe(4)
  })

  it('clamps the thumbnail frame', () => {
    expect(videoThumbnailSeekTime(undefined, 10)).toBe(0.1)
    expect(videoThumbnailSeekTime(0, 10)).toBe(0.1)
    expect(videoThumbnailSeekTime(4, 10)).toBe(4)
    expect(videoThumbnailSeekTime(10, 10)).toBeCloseTo(9.9)
  })
})
