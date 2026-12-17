const CHECKOUT_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function normalizeCheckoutEmail(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
}

export function isValidCheckoutEmail(value: string | undefined | null): boolean {
  const email = normalizeCheckoutEmail(value)
  return email.length > 0 && email.length <= 200 && CHECKOUT_EMAIL_RE.test(email)
}

function hostWithoutWww(host: string): string {
  return host.replace(/^www\./i, '')
}

/**
 * Same-site check for storefront checkout POSTs.
 * Missing Origin is allowed so honest browsers/privacy tools are not false-rejected;
 * guest abuse is still limited by rate limits and server price checks.
 */
export function checkoutRequestOriginAllowed(req: Request): boolean {
  const origin = req.headers.get('origin')?.trim()
  if (!origin) return true

  try {
    const originHost = new URL(origin).host.toLowerCase()
    const reqHost = (req.headers.get('host') || '').trim().toLowerCase()
    if (reqHost && originHost === reqHost) return true
    if (reqHost && hostWithoutWww(originHost) === hostWithoutWww(reqHost)) return true

    const site = process.env.NEXT_PUBLIC_SITE_URL?.trim()
    if (site) {
      const siteHost = new URL(site).host.toLowerCase()
      if (originHost === siteHost) return true
      if (hostWithoutWww(originHost) === hostWithoutWww(siteHost)) return true
    }
    return false
  } catch {
    return false
  }
}

export function checkoutClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown'
  return 'unknown'
}
