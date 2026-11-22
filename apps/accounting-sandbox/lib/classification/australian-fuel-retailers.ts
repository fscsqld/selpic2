/**
 * Australian fuel / petrol retailer detection for bank statement classification.
 */

export interface FuelRetailerMatch {
  category: 'EXPENSE_FUEL_TRAVEL'
  department: 'cleaning'
  brand: string
  confidence: number
  reason: string
}

/** Strong fuel-only brands — debit at these merchants is almost always fuel/travel. */
const FUEL_BRAND_PATTERNS: Array<{ patterns: string[]; brand: string }> = [
  { patterns: ['7-ELEVEN', '7ELEVEN', '7 ELEVEN', 'SEVEN ELEVEN', '7-11'], brand: '7-Eleven' },
  { patterns: ['BP CONNECT', 'BP EXP', 'BP OIL', 'BP '], brand: 'BP' },
  { patterns: ['AMPOL FOODARY', 'AMPOL', 'FOODARY'], brand: 'Ampol' },
  { patterns: ['SHELL COLES EXPRESS', 'SHELL'], brand: 'Shell' },
  { patterns: ['CALTEX STARSHOP', 'CALTEX', 'STARSHOP'], brand: 'Caltex' },
  { patterns: ['LIBERTY OIL', 'LIBERTY'], brand: 'Liberty' },
  { patterns: ['UNITED PETROLEUM', 'UNITED FUEL', 'UNITED'], brand: 'United' },
  { patterns: ['MOBIL'], brand: 'Mobil' },
  { patterns: ['METRO PETROLEUM', 'METRO FUEL', 'METRO PETROLEUM'], brand: 'Metro Petroleum' },
  { patterns: ['PUMA ENERGY', 'PUMA FUEL', 'PUMA '], brand: 'Puma Energy' },
  { patterns: ['GULL PETROLEUM', 'GULL '], brand: 'Gull' },
  { patterns: ['FREEDOM FUELS', 'FREEDOM FUEL'], brand: 'Freedom Fuels' },
  { patterns: ['PEAK OIL', 'PEAK FUEL'], brand: 'Peak Oil' },
  { patterns: ['COSTCO FUEL', 'COSTCO WHOLESALE FUEL'], brand: 'Costco Fuel' },
  { patterns: ['OTR ', 'ON THE RUN'], brand: 'OTR' },
  { patterns: ['VIBE '], brand: 'Vibe' },
  { patterns: ['EG GROUP', 'EG AMPO'], brand: 'EG Ampol' },
  { patterns: ['OOMENERGY', 'OOM ENERGY', 'OOMENRGY', 'OOMEN'], brand: 'Oom Energy' },
]

/**
 * Location-only hints when the fuel *brand* was OCR-truncated away.
 * Do NOT include bare UPP GRV / Upper Gravatt — that suburb also has Officeworks
 * (and other retailers). "V3055 … OFFICEWORKS … UPP MT GRV" must stay Officeworks.
 * Keep Gravatt East only — the original truncated 7-Eleven fixture ("Gravatt East)").
 */
const FUEL_LOCATION_HINTS: Array<{ patterns: string[]; brand: string }> = [
  {
    patterns: ['GRAVATT EAST'],
    brand: '7-Eleven',
  },
]

/** Expand truncated EFTPOS location tokens for display (when fuel brand already matched). */
const LOCATION_DISPLAY: Array<{ patterns: RegExp; label: string }> = [
  {
    patterns:
      /\b(UPPER\s+GRAVATT|UPP\s+GRAVATT|UPP\s+MT\s+GRV|UPP\s+GRV|UPPGRV|UPR\s+GRV|GRAVATT\s+EAST|MT\s+GRAVATT|MOUNT\s+GRAVATT)\b/i,
    label: 'Upper Gravatt',
  },
  { patterns: /\bWISHART\b/i, label: 'Wishart' },
]

function normalise(description: string): string {
  return description.toUpperCase().replace(/\s+/g, ' ').trim()
}

function compact(description: string): string {
  return normalise(description).replace(/[^A-Z0-9]/g, '')
}

/**
 * Match merchant patterns without letting short tokens collide with longer words.
 * Important: pattern "BP " must NOT match inside "BPAY" — `.trim()` used to turn
 * "BP " into "BP", and `text.includes("BP")` matched every Internet BPAY payment.
 */
function includesPattern(text: string, compactText: string, pattern: string): boolean {
  const raw = pattern.toUpperCase()
  const p = raw.trim()
  if (!p) return false

  // Leading/trailing spaces mean "whole token" (e.g. "BP ", "PUMA ", "GULL ").
  if (/^\s|\s$/.test(raw)) {
    const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?:^|[^A-Z0-9])${escaped}(?:[^A-Z0-9]|$)`).test(text)
  }

  if (text.includes(p)) return true
  const pc = p.replace(/[^A-Z0-9]/g, '')
  return pc.length >= 3 && compactText.includes(pc)
}

export function detectFuelRetailer(description: string): FuelRetailerMatch | null {
  const text = normalise(description)
  const compactText = compact(description)
  if (!text) return null

  // BPAY (bill payment) is not BP petrol — never classify as fuel
  if (text.includes('BPAY') || text.includes('B-PAY') || text.includes('B PAY')) {
    return null
  }

  // Named non-fuel retailers (Officeworks, Bunnings, …) — never fuel by suburb alone
  if (
    text.includes('OFFICEWORKS') ||
    text.includes('OFFICE WORKS') ||
    text.includes('BUNNINGS') ||
    text.includes('TK MAXX') ||
    text.includes('TKMAXX') ||
    text.includes('KLEENHUB') ||
    text.includes('SUPERCHEAP') ||
    text.includes('TOTAL TOOLS')
  ) {
    return null
  }

  // NAB EFTPOS often truncates to just "BP"
  if (text === 'BP') {
    return {
      category: 'EXPENSE_FUEL_TRAVEL',
      department: 'cleaning',
      brand: 'BP',
      confidence: 0.9,
      reason: 'Australian fuel retailer: BP',
    }
  }

  for (const { patterns, brand } of FUEL_BRAND_PATTERNS) {
    for (const pattern of patterns) {
      if (includesPattern(text, compactText, pattern)) {
        return {
          category: 'EXPENSE_FUEL_TRAVEL',
          department: 'cleaning',
          brand,
          confidence: 0.92,
          reason: `Australian fuel retailer: ${brand}`,
        }
      }
    }
  }

  // EFTPOS lines that lost the brand during PDF cleanup — small debit + location hint
  for (const { patterns, brand } of FUEL_LOCATION_HINTS) {
    for (const pattern of patterns) {
      if (includesPattern(text, compactText, pattern)) {
        return {
          category: 'EXPENSE_FUEL_TRAVEL',
          department: 'cleaning',
          brand,
          confidence: 0.75,
          reason: `Likely fuel purchase at ${brand} (${pattern})`,
        }
      }
    }
  }

  return null
}

export function isFuelRetailerDescription(description: string): boolean {
  return detectFuelRetailer(description) !== null
}

function resolveFuelLocationLabel(text: string): string | null {
  for (const { patterns, label } of LOCATION_DISPLAY) {
    if (patterns.test(text)) return label
  }
  return null
}

/** Preserve merchant identity in parsed NAB descriptions. */
export function extractFuelDescriptionLabel(rawDescription: string): string | null {
  const match = detectFuelRetailer(rawDescription)
  if (!match) return null

  const text = normalise(rawDescription)
  const knownLoc = resolveFuelLocationLabel(text)
  if (knownLoc) {
    return `${match.brand} ${knownLoc}`
  }

  const locationMatch = text.match(
    /(?:MT|MOUNT|GRAVATT|EAST|WEST|NORTH|SOUTH|BRISBANE|SYDNEY|MELBOURNE|WISHART|[A-Z]{3,})(?:\s+(?:MT|MOUNT|GRAVATT|EAST|WEST|[A-Z]{3,}))*/i
  )
  if (locationMatch && locationMatch[0].length > 3) {
    const loc = locationMatch[0]
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ')
    // Avoid returning brand + brand (e.g. "7-Eleven 7-Eleven")
    if (normalise(loc) === normalise(match.brand)) return match.brand
    return `${match.brand} ${loc}`
  }

  return match.brand
}

export const AU_FUEL_RETAILER_PATTERNS = FUEL_BRAND_PATTERNS.flatMap((b) => b.patterns)
