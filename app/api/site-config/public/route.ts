import { NextResponse } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { supabaseNoSessionClientOptions } from '@/lib/supabase/adminFetch'
import { STOREFRONT_CMS_CONFIG_KEY } from '@/lib/siteConfigConstants'
import { unwrapSiteConfigValue } from '@/lib/siteConfigWritePayload'
import {
  PUBLIC_SITE_CONFIG_CACHE_CONTROL,
  PUBLIC_SITE_CONFIG_NO_STORE,
} from '@/lib/publicSiteConfigCache'
import {
  migrateLegacyContactHoursContentItems,
  migrateLegacyPickupLocations,
  migrateLegacyPickupShippingOptions,
} from '@/lib/storeBusinessHours'
import { migrateLegacyTermsDispatchContentItems } from '@/lib/orderDispatchTime'

export const runtime = 'nodejs'

let anonClient: SupabaseClient | null = null

function getSiteConfigClient(): SupabaseClient | null {
  if (isSupabaseConfigured()) {
    return getSupabaseAdmin()
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!url || !anon) return null
  if (!anonClient) {
    anonClient = createClient(url, anon, supabaseNoSessionClientOptions())
  }
  return anonClient
}

/**
 * Public storefront CMS snapshot from server-side Supabase client.
 * Short CDN cache (60s) + SWR — admin edits appear within ~60–300s on storefront.
 */
export async function GET(req: Request) {
  // Admin reads bypass the CDN so a stale snapshot is never saved back.
  const bypassCache = new URL(req.url).searchParams.has('cb')
  const client = getSiteConfigClient()
  if (!client) {
    return NextResponse.json(
      { success: false, message: 'Supabase is not configured.' },
      { status: 500, headers: { 'Cache-Control': PUBLIC_SITE_CONFIG_NO_STORE } }
    )
  }

  try {
    const { data, error } = await client
      .from('site_configs')
      .select('value, updated_at')
      .eq('config_key', STOREFRONT_CMS_CONFIG_KEY)
      .maybeSingle()

    if (error) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 500, headers: { 'Cache-Control': PUBLIC_SITE_CONFIG_NO_STORE } }
      )
    }

    const normalizedValue = unwrapSiteConfigValue(data?.value) ?? {}
    const value = {
      ...normalizedValue,
      ...(Array.isArray(normalizedValue.contentItems)
        ? {
            contentItems: migrateLegacyTermsDispatchContentItems(
              migrateLegacyContactHoursContentItems(normalizedValue.contentItems)
            ),
          }
        : {}),
      ...(Array.isArray(normalizedValue.pickupLocations)
        ? { pickupLocations: migrateLegacyPickupLocations(normalizedValue.pickupLocations) }
        : {}),
      ...(Array.isArray(normalizedValue.shippingOptions)
        ? { shippingOptions: migrateLegacyPickupShippingOptions(normalizedValue.shippingOptions) }
        : {}),
    }

    return NextResponse.json(
      {
        success: true,
        updatedAt: data?.updated_at || null,
        value,
      },
      {
        headers: {
          'Cache-Control': bypassCache ? PUBLIC_SITE_CONFIG_NO_STORE : PUBLIC_SITE_CONFIG_CACHE_CONTROL,
        },
      }
    )
  } catch (e) {
    return NextResponse.json(
      { success: false, message: e instanceof Error ? e.message : 'Unknown error' },
      { status: 500, headers: { 'Cache-Control': PUBLIC_SITE_CONFIG_NO_STORE } }
    )
  }
}
