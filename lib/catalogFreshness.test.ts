import { describe, expect, it } from 'vitest'
import {
  isCatalogWriteStale,
  isRemoteCatalogOlderThanLocal,
  maxProductUpdatedAt,
} from './catalogFreshness'

describe('catalogFreshness', () => {
  it('treats a lagging public catalog as older than a just-saved local product', () => {
    expect(
      isRemoteCatalogOlderThanLocal({
        remoteUpdatedAt: '2026-12-23T13:20:00.000Z',
        localCatalogUpdatedAt: '2026-12-23T13:30:52.000Z',
        localProducts: [{ updatedAt: '2026-12-23T13:30:50.000Z' }],
        remoteProducts: [{ updatedAt: '2026-12-23T13:20:00.000Z' }],
      })
    ).toBe(true)
  })

  it('allows a newer server catalog to replace an older local snapshot', () => {
    expect(
      isRemoteCatalogOlderThanLocal({
        remoteUpdatedAt: '2026-12-23T13:40:00.000Z',
        localCatalogUpdatedAt: '2026-12-23T13:30:52.000Z',
        localProducts: [{ updatedAt: '2026-12-23T13:30:50.000Z' }],
        remoteProducts: [{ updatedAt: '2026-12-23T13:40:00.000Z' }],
      })
    ).toBe(false)
  })

  it('does not block hydration when local timestamps are missing', () => {
    expect(
      isRemoteCatalogOlderThanLocal({
        remoteUpdatedAt: '2026-12-23T13:40:00.000Z',
        localCatalogUpdatedAt: '',
        localProducts: [{ updatedAt: undefined }],
        remoteProducts: [{ updatedAt: '2026-12-23T13:40:00.000Z' }],
      })
    ).toBe(false)
  })

  it('treats matching snapshot times as current, including product-only fallbacks', () => {
    expect(
      isRemoteCatalogOlderThanLocal({
        remoteUpdatedAt: '2026-12-23T13:30:52.000Z',
        localCatalogUpdatedAt: '2026-12-23T13:30:52.000Z',
        localProducts: [{ updatedAt: '2026-12-23T13:30:50.000Z' }],
        remoteProducts: [{ updatedAt: '2026-12-23T13:30:52.000Z' }],
      })
    ).toBe(false)
    expect(
      isRemoteCatalogOlderThanLocal({
        remoteUpdatedAt: null,
        localCatalogUpdatedAt: '',
        localProducts: [{ updatedAt: '2026-12-23T13:30:50.000Z' }],
        remoteProducts: [{ updatedAt: '2026-12-23T13:20:00.000Z' }],
      })
    ).toBe(true)
  })

  it('rejects a catalog write whose base version is no longer current', () => {
    expect(
      isCatalogWriteStale({
        baseUpdatedAt: '2026-12-23T13:20:00.000Z',
        serverUpdatedAt: '2026-12-23T13:30:52.000Z',
      })
    ).toBe(true)
    expect(
      isCatalogWriteStale({
        baseUpdatedAt: '2026-12-23T13:30:52.000Z',
        serverUpdatedAt: '2026-12-23T13:30:52.000Z',
      })
    ).toBe(false)
    expect(
      isCatalogWriteStale({
        baseUpdatedAt: '',
        serverUpdatedAt: '2026-12-23T13:30:52.000Z',
      })
    ).toBe(false)
  })

  it('reads the newest product timestamp', () => {
    expect(
      maxProductUpdatedAt([
        { updatedAt: '2026-12-23T13:20:00.000Z' },
        { updatedAt: '2026-12-23T13:30:50.000Z' },
      ])
    ).toBe(Date.parse('2026-12-23T13:30:50.000Z'))
  })
})
