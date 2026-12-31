import { NextResponse } from 'next/server'

import { STOREFRONT_CMS_CONFIG_KEY } from '@/lib/siteConfigConstants'
import { parseSiteConfigWriteBody, unwrapSiteConfigValue } from '@/lib/siteConfigWritePayload'
import {
  SITE_CONFIG_CONFLICT_MESSAGE,
  isSameSiteConfigContent,
  isSiteConfigWriteConflict,
  nextSiteConfigVersion,
  parseSiteConfigVersion,
  readExpectedSiteConfigVersions,
} from '@/lib/siteConfigVersion'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import { requireAdminPermission } from '@/lib/supabase/requireAdminPermission'

export const runtime = 'nodejs'

const jsonHeaders = { 'Cache-Control': 'no-store' as const }

/**
 * Admin CMS write: service-role upsert of `storefront_cms`.
 * Browser clients must not upsert `site_configs` directly (RLS blocks anon).
 */
export async function PUT(req: Request) {
  const gate = await requireAdminPermission('content:write')
  if (!gate.ok) {
    return NextResponse.json(
      {
        success: false,
        message:
          gate.status === 401
            ? 'Sign in with a Supabase admin email. Legacy local admin cannot save CMS to the cloud.'
            : 'Forbidden — content write permission required to save CMS settings.',
      },
      { status: gate.status, headers: jsonHeaders }
    )
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { success: false, message: 'Supabase is not configured (service role key missing).' },
      { status: 500, headers: jsonHeaders }
    )
  }

  const body = await req.json().catch(() => null)
  const parsed = parseSiteConfigWriteBody(body)
  if (!parsed.ok) {
    return NextResponse.json({ success: false, message: parsed.message }, { status: 400, headers: jsonHeaders })
  }

  try {
    const admin = getSupabaseAdmin()
    const expected = readExpectedSiteConfigVersions(body)
    const requestedMs = parseSiteConfigVersion((body as { writeVersion?: unknown }).writeVersion)
    const nowMs = Date.now()
    // Accept the tab's version so a retry after a lost response is not treated as a conflict.
    const writeMs =
      requestedMs !== null && Math.abs(requestedMs - nowMs) < 10 * 60 * 1000 ? requestedMs : nowMs

    let currentVersion: string | null = null
    if (expected.length > 0) {
      const { data: current, error: readError } = await admin
        .from('site_configs')
        .select('value, updated_at')
        .eq('config_key', STOREFRONT_CMS_CONFIG_KEY)
        .maybeSingle()
      if (readError) {
        return NextResponse.json(
          { success: false, message: readError.message },
          { status: 500, headers: jsonHeaders }
        )
      }
      currentVersion = current?.updated_at || null
      if (currentVersion) {
        if (isSameSiteConfigContent(unwrapSiteConfigValue(current?.value), parsed.value)) {
          return NextResponse.json(
            { success: true, configKey: STOREFRONT_CMS_CONFIG_KEY, updatedAt: currentVersion },
            { headers: jsonHeaders }
          )
        }
        if (isSiteConfigWriteConflict(expected, currentVersion)) {
          return NextResponse.json(
            { success: false, conflict: true, message: SITE_CONFIG_CONFLICT_MESSAGE },
            { status: 409, headers: jsonHeaders }
          )
        }
      }
    }

    const updatedAt = nextSiteConfigVersion(currentVersion, writeMs)
    const { data, error } = currentVersion
      ? await admin
          .from('site_configs')
          .update({ value: parsed.value, updated_at: updatedAt })
          .eq('config_key', STOREFRONT_CMS_CONFIG_KEY)
          .eq('updated_at', currentVersion)
          .select('config_key, updated_at')
          .maybeSingle()
      : await admin
          .from('site_configs')
          .upsert(
            {
              config_key: STOREFRONT_CMS_CONFIG_KEY,
              value: parsed.value,
              updated_at: updatedAt,
            },
            { onConflict: 'config_key' }
          )
          .select('config_key, updated_at')
          .maybeSingle()

    if (!error && currentVersion && !data?.config_key) {
      return NextResponse.json(
        { success: false, conflict: true, message: SITE_CONFIG_CONFLICT_MESSAGE },
        { status: 409, headers: jsonHeaders }
      )
    }

    if (error) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 500, headers: jsonHeaders }
      )
    }

    if (!data?.config_key) {
      return NextResponse.json(
        { success: false, message: 'Save returned no row. Check site_configs exists.' },
        { status: 500, headers: jsonHeaders }
      )
    }

    return NextResponse.json(
      { success: true, configKey: data.config_key, updatedAt: data.updated_at || updatedAt },
      { headers: jsonHeaders }
    )
  } catch (e) {
    return NextResponse.json(
      { success: false, message: e instanceof Error ? e.message : 'Unknown error' },
      { status: 500, headers: jsonHeaders }
    )
  }
}
