/**
 * Internet BPAY / B-Pay — keep the biller (company) name, never collapse to fuel "BP".
 *
 * NAB examples:
 * - "INTERNET BPAY 75556 ATO" → "BPAY ATO"
 * - "INTERNET BPAY 2143 BRISBANE CITY COUNCIL" → "BPAY Brisbane City Council"
 */

function normalise(description: string): string {
  return description.toUpperCase().replace(/\s+/g, ' ').trim()
}

function titleCaseWords(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      if (/^(ATO|BAS|GST|ABN|BCC|TPG)$/i.test(w)) return w.toUpperCase()
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
    })
    .join(' ')
}

/**
 * Known biller aliases → short display name (after "BPAY ").
 * Do NOT map bare GST/BAS → ATO — commercial BPAY (Signet office supplies, etc.)
 * often mentions GST on the same line and is not a tax remittance.
 */
const KNOWN_BILLERS: Array<{ patterns: RegExp[]; name: string }> = [
  {
    patterns: [
      /\bATO\b/,
      /AUSTRALIAN\s+TAXATION/,
      /\bACTIVITY\s+STATEMENT\b/,
      /\bI00\d\b/,
    ],
    name: 'ATO',
  },
  {
    patterns: [/\bSIGNET\b/],
    name: 'Signet Pty Ltd',
  },
  {
    patterns: [/BRISBANE\s+CITY/, /\bBCC\b/],
    name: 'Brisbane City Council',
  },
  {
    patterns: [/ENERGEX/, /ENERGY\s*QLD/, /ENERGY\s+QUEENSLAND/],
    name: 'Energex',
  },
  {
    patterns: [/ORIGIN\s+ENERGY/],
    name: 'Origin Energy',
  },
  {
    patterns: [/ALINTA/],
    name: 'Alinta Energy',
  },
  {
    patterns: [/TELSTRA/],
    name: 'Telstra',
  },
  {
    patterns: [/OPTUS/],
    name: 'Optus',
  },
  {
    patterns: [/\bTPG\b/],
    name: 'TPG',
  },
  {
    patterns: [/ALLIANZ/],
    name: 'Allianz',
  },
  {
    patterns: [/\bRACQ\b/],
    name: 'RACQ',
  },
]

export function isBpayDescription(description: string): boolean {
  const t = normalise(description)
  return t.includes('BPAY') || t.includes('B-PAY') || /\bB\s+PAY\b/.test(t)
}

/**
 * Build a stable display / stored label: "BPAY {Biller}".
 * Returns null when the narrative is not a BPAY payment.
 */
export function extractBpayDescriptionLabel(rawDescription: string): string | null {
  if (!isBpayDescription(rawDescription)) return null

  const text = normalise(rawDescription)

  for (const { patterns, name } of KNOWN_BILLERS) {
    if (patterns.some((re) => re.test(text))) {
      return `BPAY ${name}`
    }
  }

  // Strip channel + BPAY token + leading biller codes, keep remaining merchant words
  let rest = text
    .replace(/\bINTERNET\s+/g, ' ')
    .replace(/\bB-?PAY\b/g, ' ')
    .replace(/\bB\s+PAY\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  rest = rest.replace(/^\d{3,8}\s+/, '').trim()
  // NAB sometimes leaves a stray "BP" token before the real biller ("BP SIGNET")
  rest = rest.replace(/^BP\s+/i, '').trim()

  const words = rest.split(/\s+/).filter((w) => {
    if (!w || w.length < 2) return false
    if (/^\d+$/.test(w)) return false
    return true
  })

  if (words.length === 0) return 'BPAY'
  return `BPAY ${titleCaseWords(words.slice(0, 5).join(' '))}`
}

/** True when this BPAY line is an ATO / Activity Statement remittance (not commercial). */
export function isBpayAtoRemittance(description: string): boolean {
  if (!isBpayDescription(description)) return false
  const text = normalise(description)
  // Commercial billers first — never treat as ATO
  if (/\bSIGNET\b/.test(text)) return false
  return (
    /\bATO\b/.test(text) ||
    /AUSTRALIAN\s+TAXATION/.test(text) ||
    /\bACTIVITY\s+STATEMENT\b/.test(text) ||
    /\bI00\d\b/.test(text)
  )
}
