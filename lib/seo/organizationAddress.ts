/** Split "7 Harvest St, Mansfield QLD 4122, Australia" into schema.org PostalAddress fields. */
export function buildOrganizationPostalAddress(address: string): Record<string, string> {
  const raw = String(address || '').trim()
  const match = raw.match(
    /^(.+?),\s*([^,]+?)\s+(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s+(\d{4})(?:,?\s*Australia)?$/i
  )
  if (!match) return { '@type': 'PostalAddress', streetAddress: raw, addressCountry: 'AU' }
  return {
    '@type': 'PostalAddress',
    streetAddress: match[1].trim(),
    addressLocality: match[2].trim(),
    addressRegion: match[3].toUpperCase(),
    postalCode: match[4],
    addressCountry: 'AU',
  }
}
