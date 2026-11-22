/**
 * Named AU retail merchants on bank lines — always win over fuel *location* heuristics.
 *
 * Learned (SELPIC): NAB "V3055 16/07 OFFICEWORKS 0431 UPP MT GRV … $224"
 * was rewritten to "7-Eleven Upper Gravatt" because UPP/GRV matched fuel location
 * hints. Officeworks Upper Gravatt is office supplies, not fuel.
 */

export interface RetailMerchantMatch {
  brand: string
  category: string
  department: 'cleaning'
  confidence: number
  reason: string
}

const RETAIL_MERCHANTS: Array<{
  patterns: RegExp[]
  brand: string
  category: string
  confidence: number
}> = [
  {
    patterns: [/\bOFFICE\s*WORKS\b/i, /\bOFFICEWORKS\b/i],
    brand: 'Officeworks',
    category: 'EXPENSE_OFFICE_SUPPLIES',
    confidence: 0.96,
  },
  {
    patterns: [/\bBUNNINGS\b/i],
    brand: 'Bunnings',
    category: 'EXPENSE_REPAIRS_MAINTENANCE',
    confidence: 0.95,
  },
  {
    patterns: [/\bTK\s*MAXX\b/i, /\bTKMAXX\b/i],
    brand: 'TK Maxx',
    category: 'EXPENSE_OFFICE_SUPPLIES',
    confidence: 0.92,
  },
  {
    patterns: [/\bKLEENHUB\b/i],
    brand: 'KleenHub',
    category: 'EXPENSE_CLEANING_SUPPLIES',
    confidence: 0.94,
  },
  {
    patterns: [/\bSUPERCHEAP\s+AUTO\b/i],
    brand: 'Supercheap Auto',
    category: 'EXPENSE_MOTOR_VEHICLE',
    confidence: 0.93,
  },
  {
    patterns: [/\bTOTAL\s+TOOLS\b/i],
    brand: 'Total Tools',
    category: 'EXPENSE_REPAIRS_MAINTENANCE',
    confidence: 0.93,
  },
]

const LOCATION_LABELS: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern:
      /\b(UPPER\s+GRAVATT|UPP\s+GRAVATT|UPP\s+MT\s+GRV|UPP\s+GRV|UPPGRV|UPR\s+GRV|GRAVATT\s+EAST|MT\s+GRAVATT|MOUNT\s+GRAVATT)\b/i,
    label: 'Upper Gravatt',
  },
  { pattern: /\bWISHART\b/i, label: 'Wishart' },
]

function normalise(description: string): string {
  return description.toUpperCase().replace(/\s+/g, ' ').trim()
}

/** Suburb-only leftovers after OFFICEWORKS brand was stripped (no fuel brand token). */
export function isBareUpperGravattSuburbLabel(description: string): boolean {
  const t = normalise(description)
  return (
    t === 'UPP GRV' ||
    t === 'UPP MT GRV' ||
    t === 'UPPMT GRV' ||
    t === 'UPPGRV' ||
    t === 'UPPER GRAVATT'
  )
}

export function detectKnownRetailMerchant(
  description: string
): RetailMerchantMatch | null {
  const text = normalise(description)
  if (!text) return null

  for (const m of RETAIL_MERCHANTS) {
    if (m.patterns.some((re) => re.test(text))) {
      return {
        brand: m.brand,
        category: m.category,
        department: 'cleaning',
        confidence: m.confidence,
        reason: `Known retail merchant: ${m.brand}`,
      }
    }
  }
  return null
}

/** True when a non-fuel retail brand is present (blocks fuel location-only guesses). */
export function hasKnownNonFuelRetailMerchant(description: string): boolean {
  return detectKnownRetailMerchant(description) !== null
}

/**
 * Display / stored label: "Officeworks" or "Officeworks Upper Gravatt".
 */
export function extractRetailMerchantLabel(rawDescription: string): string | null {
  const match = detectKnownRetailMerchant(rawDescription)
  if (!match) return null

  const text = normalise(rawDescription)
  for (const { pattern, label } of LOCATION_LABELS) {
    if (pattern.test(text)) {
      return `${match.brand} ${label}`
    }
  }
  return match.brand
}
