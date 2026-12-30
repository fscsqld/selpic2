import 'server-only'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { supabaseNoSessionClientOptions } from '@/lib/supabase/adminFetch'
import { STOREFRONT_CMS_CONFIG_KEY } from '@/lib/siteConfigConstants'
import { unwrapSiteConfigValue } from '@/lib/siteConfigWritePayload'
import type { CategoryItem, ContentItem, HeroSlide, HeroSliderSettings } from '@/lib/contentStore'
import { migrateMarketSNamingContentItems } from '@/lib/marketSNamingCopy'
import { migrateLegacyContactHoursContentItems } from '@/lib/storeBusinessHours'
import { migrateLegacyTermsDispatchContentItems } from '@/lib/orderDispatchTime'
import type { StickersCollectionCmsRow } from '@/lib/stickersCollectionSeo'
import type { StorefrontHomeCmsSnapshot } from '@/lib/storefrontHomeCms'
import {
  selectHotGoodsHubCms,
  type HotGoodsHubCmsSnapshot,
} from '@/lib/hotGoodsHubCms'

let cmsSnapshotAnonClient: SupabaseClient | null = null

function getCmsSnapshotClient(): SupabaseClient | null {
  if (isSupabaseConfigured()) {
    return getSupabaseAdmin()
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!url || !anon) return null
  if (!cmsSnapshotAnonClient) {
    cmsSnapshotAnonClient = createClient(url, anon, supabaseNoSessionClientOptions())
  }
  return cmsSnapshotAnonClient
}

async function readStorefrontCmsValue(): Promise<Record<string, unknown> | null> {
  const client = getCmsSnapshotClient()
  if (!client) return null
  try {
    const { data, error } = await client
      .from('site_configs')
      .select('value')
      .eq('config_key', STOREFRONT_CMS_CONFIG_KEY)
      .maybeSingle()
    if (error || !data) return null
    return unwrapSiteConfigValue(data.value)
  } catch {
    return null
  }
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

export async function readStorefrontCmsNav(): Promise<{
  subcategoryItems: StickersCollectionCmsRow[]
  categoryItems: CategoryHubSnapshot[]
}> {
  const obj = await readStorefrontCmsValue()
  return {
    subcategoryItems: asArray<StickersCollectionCmsRow>(obj?.subcategoryItems),
    categoryItems: asArray<CategoryHubSnapshot>(obj?.categoryItems),
  }
}

export type CategoryHubSnapshot = {
  title?: string
  linkUrl?: string
  isActive?: boolean
}

export async function readStorefrontSectionContent(
  section: ContentItem['section']
): Promise<ContentItem[]> {
  const obj = await readStorefrontCmsValue()
  return migrateLegacyTermsDispatchContentItems(
    migrateLegacyContactHoursContentItems(
      migrateMarketSNamingContentItems(asArray<ContentItem>(obj?.contentItems))
    )
  )
    .filter((item) => item && item.section === section && item.isActive)
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
}

export async function readStorefrontHomeCmsSnapshot(): Promise<StorefrontHomeCmsSnapshot | null> {
  const obj = await readStorefrontCmsValue()
  if (!obj) return null
  const snapshot: StorefrontHomeCmsSnapshot = {
    contentItems: migrateMarketSNamingContentItems(asArray<ContentItem>(obj.contentItems)),
    heroSlides: asArray<HeroSlide>(obj.heroSlides),
    heroSliderSettings:
      obj.heroSliderSettings && typeof obj.heroSliderSettings === 'object'
        ? (obj.heroSliderSettings as HeroSliderSettings)
        : null,
    categoryItems: asArray<CategoryItem>(obj.categoryItems),
  }
  if (
    snapshot.contentItems.length === 0 &&
    snapshot.heroSlides.length === 0 &&
    snapshot.categoryItems.length === 0
  ) {
    return null
  }
  return snapshot
}

/** Market S hub hero copy for /hot-goods first HTML. Does not read homepage heroSlides. */
export async function readStorefrontHotGoodsHubCms(): Promise<HotGoodsHubCmsSnapshot> {
  const obj = await readStorefrontCmsValue()
  return selectHotGoodsHubCms({
    categoryHeroSlides: obj?.categoryHeroSlides,
    categoryItems: obj?.categoryItems,
  })
}
