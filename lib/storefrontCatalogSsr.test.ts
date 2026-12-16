import { describe, expect, it } from 'vitest'
import { pickStorefrontProducts } from './storefrontCatalogSsr'
import type { Product } from './store'

function sku(id: string): Product {
  return {
    id,
    name: id,
    price: 1,
    image: '/images/logo.png',
    category: 'Stickers',
    description: '',
    inStock: true,
  } as Product
}

describe('pickStorefrontProducts', () => {
  it('uses the server catalog before the store hydrates', () => {
    const initial = [sku('a')]
    expect(pickStorefrontProducts([], initial, false).map((p) => p.id)).toEqual(['a'])
  })

  it('prefers hydrated store products when they exist', () => {
    expect(
      pickStorefrontProducts([sku('live')], [sku('ssr')], true).map((p) => p.id).sort()
    ).toEqual(['live', 'ssr'])
  })

  it('lets the hydrated store overwrite the same catalog id', () => {
    const live = { ...sku('a'), name: 'Live name' }
    const ssr = { ...sku('a'), name: 'SSR name' }
    expect(pickStorefrontProducts([live], [ssr], true)[0]?.name).toBe('Live name')
  })

  it('allocates a new merged array on every call after hydrate', () => {
    const live = [sku('live')]
    const ssr = [sku('ssr')]
    const first = pickStorefrontProducts(live, ssr, true)
    const second = pickStorefrontProducts(live, ssr, true)
    expect(first.map((p) => p.id).sort()).toEqual(['live', 'ssr'])
    expect(second).not.toBe(first)
  })

  it('keeps the live store array identity when there is no server catalog to merge', () => {
    const live = [sku('live')]
    expect(pickStorefrontProducts(live, [], true)).toBe(live)
  })

  it('keeps the server catalog if the hydrated store is still empty', () => {
    expect(
      pickStorefrontProducts([], [sku('ssr')], true).map((p) => p.id)
    ).toEqual(['ssr'])
  })
})
