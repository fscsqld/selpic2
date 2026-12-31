import 'server-only'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { supabaseNoSessionClientOptions } from '@/lib/supabase/adminFetch'
import { STOREFRONT_CMS_CONFIG_KEY } from '@/lib/siteConfigConstants'
import { unwrapSiteConfigValue } from '@/lib/siteConfigWritePayload'
import type { CmsSitemapCategory, CmsSitemapSubcategory } from '@/lib/storefrontSitemapPaths'

import { keepLastGoodRender } from '@/lib/seo/revalidationGuard'

let cmsSitemapAnonClient: SupabaseClient | null = null

function getCmsSitemapClient(): SupabaseClient | null {
  if (isSupabaseConfigured()) {
    return getSupabaseAdmin()
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!url || !anon) return null
  if (!cmsSitemapAnonClient) {
    cmsSitemapAnonClient = createClient(url, anon, supabaseNoSessionClientOptions())
  }
  return cmsSitemapAnonClient
}

export async function readCmsNavForSitemap(): Promise<{
  subcategoryItems: CmsSitemapSubcategory[]
  categoryItems: CmsSitemapCategory[]
}> {
  const client = getCmsSitemapClient()
  if (!client) {
    return { subcategoryItems: [], categoryItems: [] }
  }
  let failed = false
  try {
    const { data, error } = await client
      .from('site_configs')
      .select('value')
      .eq('config_key', STOREFRONT_CMS_CONFIG_KEY)
      .maybeSingle()
    if (error) throw error
    if (!data) {
      return { subcategoryItems: [], categoryItems: [] }
    }
    const obj = unwrapSiteConfigValue(data.value)
    const subcategoryItems = Array.isArray(obj?.subcategoryItems)
      ? (obj.subcategoryItems as CmsSitemapSubcategory[])
      : []
    const categoryItems = Array.isArray(obj?.categoryItems)
      ? (obj.categoryItems as CmsSitemapCategory[])
      : []
    return { subcategoryItems, categoryItems }
  } catch {
    failed = true
  }
  if (failed) keepLastGoodRender('sitemap CMS')
  return { subcategoryItems: [], categoryItems: [] }
}
