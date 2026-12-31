import {
  MARKET_S_HYGIENE_REFUND_BODY,
  MARKET_S_HYGIENE_REFUND_BODY_LEGACY,
  MARKET_S_HYGIENE_REFUND_LIST,
  MARKET_S_HYGIENE_REFUND_LIST_LEGACY,
} from './marketSHygieneCopy'
import {
  MARKET_S_PREORDER_REFUND_BODY,
  MARKET_S_PREORDER_REFUND_BODY_LEGACY,
  MARKET_S_PREORDER_REFUND_LIST,
  MARKET_S_PREORDER_REFUND_LIST_LEGACY,
  MARKET_S_PREORDER_REFUND_TITLE,
} from './marketSPreorder'

/**
 * Admin CMS stores policy rows with English `title` fields; older page code used Korean labels.
 * Maps UI/legacy keys → canonical `contentStore` titles so `getContent()` resolves persisted data.
 */

export function createPolicyContentGetter(
  items: { title: string; content?: string }[],
  aliases: Record<string, string>
) {
  return (title: string): string => {
    const canonical = aliases[title] ?? title
    const fromCanonical = items.find((i) => i.title === canonical)?.content
    if (fromCanonical != null && String(fromCanonical).trim() !== '') return String(fromCanonical)
    const fromRaw = items.find((i) => i.title === title)?.content
    return fromRaw != null ? String(fromRaw) : ''
  }
}

/** app/privacy/page.tsx */
export const PRIVACY_TITLE_ALIASES: Record<string, string> = {
  'Privacy Policy 제목': 'Privacy Policy Title',
  'Privacy Policy 부제목': 'Privacy Policy Subtitle',
  'Introduction 제목': 'Introduction Title',
  'Introduction 내용': 'Introduction Content',
  'Information We Collect 제목': 'Information We Collect Title',
  'Information We Collect 설명': 'Information We Collect Description',
  'How We Collect Information 제목': 'How We Collect Information Title',
  'How We Collect Information 설명': 'How We Collect Information Description',
  'How We Collect Information 목록': 'How We Collect Information List',
  'How We Collect Information 설명2': 'How We Collect Information Description 2',
  'Purpose of Collection and Use 제목': 'Purpose of Collection and Use Title',
  'Purpose of Collection and Use 설명': 'Purpose of Collection and Use Description',
  'How We Use Information 목록': 'How We Use Information List',
  'Direct Marketing 제목': 'Direct Marketing Title',
  'Direct Marketing 설명': 'Direct Marketing Description',
  'Direct Marketing 목록': 'Direct Marketing List',
  'Disclosure to Third Parties 제목': 'Disclosure to Third Parties Title',
  'Disclosure to Third Parties 설명': 'Disclosure to Third Parties Description',
  'Disclosure to Third Parties 목록': 'Disclosure to Third Parties List',
  'Disclosure to Third Parties 설명2': 'Disclosure to Third Parties Description 2',
  'Data Security 제목': 'Data Security Title',
  'Data Security 설명': 'Data Security Description',
  'Data Security 목록': 'Data Security List',
  'Access and Correction 제목': 'Access and Correction Title',
  'Your Rights 설명': 'Access and Correction Description',
  'Your Rights 목록': 'Access and Correction List',
  'Making a Complaint 제목': 'Making a Complaint Title',
  'Making a Complaint 설명': 'Making a Complaint Description',
  'Making a Complaint 목록': 'Making a Complaint List',
  'Contact Information 제목': 'Contact Information Title',
  'Contact Information 설명': 'Contact Information Description',
}

/** app/terms/page.tsx */
export const TERMS_TITLE_ALIASES: Record<string, string> = {
  'Terms and Conditions 제목': 'Terms and Conditions Title',
  'Terms and Conditions 부제목': 'Terms and Conditions Subtitle',
  'Agreement to Terms 제목': 'Agreement to Terms Title',
  'Agreement to Terms 내용': 'Agreement to Terms Content',
  'Use of Service 제목': 'Use of Service Title',
  'Permitted Uses 제목': 'Permitted Uses Title',
  'Permitted Uses 목록': 'Permitted Uses List',
  'Prohibited Uses 제목': 'Prohibited Uses Title',
  'Prohibited Uses 내용': 'Prohibited Uses Content',
  'Prohibited Uses 목록': 'Prohibited Uses List',
  'Orders and Payment 제목': 'Orders and Payment Title',
  'Order Processing 제목': 'Order Processing Title',
  'Order Processing 목록': 'Order Processing List',
  'Payment Terms 제목': 'Payment Terms Title',
  'Payment Terms 목록': 'Payment Terms List',
  'Official Store and Marketplaces 제목': 'Official Store and Marketplaces Title',
  'Official Store and Marketplaces 내용': 'Official Store and Marketplaces Content',
  'Intellectual Property 제목': 'Intellectual Property Title',
  'SELPIC Rights 제목': 'Selpic Rights Title',
  'SELPIC Rights 내용': 'Selpic Rights Content',
  'Selpic Rights 제목': 'Selpic Rights Title',
  'Selpic Rights 내용': 'Selpic Rights Content',
  'User Content 제목': 'User Content Title',
  'User Content 목록': 'User Content List',
  'Limitation of Liability 제목': 'Limitation of Liability Title',
  'Limitation of Liability 내용': 'Limitation of Liability Content',
  'Limitation of Liability 목록': 'Limitation of Liability List',
  'Limitation of Liability 내용2': 'Limitation of Liability Content 2',
  'Limitation of Liability 목록2': 'Limitation of Liability List 2',
  'Returns and Refunds 제목': 'Returns and Refunds Title',
  'Return Policy 제목': 'Return Policy Title',
  'Return Policy 목록': 'Return Policy List',
  'Refund Process 제목': 'Refund Process Title',
  'Refund Process 목록': 'Refund Process List',
  'Changes to Terms 제목': 'Changes to Terms Title',
  'Changes to Terms 내용': 'Changes to Terms Content',
  'Governing Law 제목': 'Governing Law Title',
  'Governing Law 내용': 'Governing Law Content',
  'Governing Law 목록': 'Governing Law List',
  'Contact Information 제목': 'Contact Information Title',
  'Contact Information 설명': 'Contact Information Description',
}

/** app/refund/page.tsx */
export const REFUND_TITLE_ALIASES: Record<string, string> = {
  'Section 1 내용': 'Section 1 Content',
  'Section 1 목록': 'Section 1 List',
  'Section 2 내용': 'Section 2 Content',
  'Section 2 목록': 'Section 2 List',
  'Section 3 내용': 'Section 3 Content',
  'Section 3 목록': 'Section 3 List',
  'Section 4 내용': 'Section 4 Content',
  'Section 4 목록': 'Section 4 List',
  'Section 5 내용': 'Section 5 Content',
  'Section 5 목록': 'Section 5 List',
}

export type PolicySection = 'privacy' | 'terms' | 'refund'

const POLICY_ALIASES: Record<PolicySection, Record<string, string>> = {
  privacy: PRIVACY_TITLE_ALIASES,
  terms: TERMS_TITLE_ALIASES,
  refund: REFUND_TITLE_ALIASES,
}

export function isPolicySection(section: unknown): section is PolicySection {
  return section === 'privacy' || section === 'terms' || section === 'refund'
}

type PolicyRow = {
  section?: string
  title?: string
  content?: string
  order?: number
  isActive?: boolean
  updatedAt?: Date | string
}

const titleKey = (title: unknown) => String(title ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const hasContent = (row: PolicyRow) => row.content != null && String(row.content).trim() !== ''
const updatedMs = (row: PolicyRow) => (row.updatedAt ? new Date(row.updatedAt).getTime() || 0 : 0)

const canonicalByKey = new Map<PolicySection, Map<string, string>>(
  (Object.keys(POLICY_ALIASES) as PolicySection[]).map((section) => [
    section,
    new Map(Object.values(POLICY_ALIASES[section]).map((title) => [titleKey(title), title])),
  ])
)

/** Stored English title for a policy field, whatever alias or casing is given. */
export function canonicalPolicyTitle(section: PolicySection, title: string): string {
  const mapped = POLICY_ALIASES[section][title] ?? title
  return canonicalByKey.get(section)?.get(titleKey(mapped)) ?? mapped.trim()
}

/** Rows for one field, best write target first: exact canonical title, then lowest order. */
function policyRowsFor<T extends PolicyRow>(items: T[], section: PolicySection, canonical: string): T[] {
  const key = titleKey(canonical)
  return items
    .filter((i) => i && (i.section === undefined || i.section === section) && titleKey(i.title) === key)
    .sort(
      (a, b) =>
        Number(b.title === canonical) - Number(a.title === canonical) ||
        (Number(a.order) || 0) - (Number(b.order) || 0)
    )
}

/** Older Quick Edit saved copies such as "Terms and Conditions subtitle"; the latest edit wins. */
function newestPolicyRow<T extends PolicyRow>(rows: T[]): T | undefined {
  let best: T | undefined
  for (const row of rows) {
    if (row.isActive === false || !hasContent(row)) continue
    if (!best || updatedMs(row) > updatedMs(best)) best = row
  }
  return best
}

function legacyPolicyRow<T extends PolicyRow>(items: T[], section: PolicySection, canonical: string): T | undefined {
  const aliases = POLICY_ALIASES[section]
  return items.find(
    (i) =>
      i &&
      (i.section === undefined || i.section === section) &&
      i.isActive !== false &&
      aliases[String(i.title)] === canonical &&
      hasContent(i)
  )
}

/** The row the public page shows for this field. */
export function findPolicyContent<T extends PolicyRow>(
  items: T[] | null | undefined,
  section: PolicySection,
  title: string
): T | undefined {
  const list = Array.isArray(items) ? items : []
  const canonical = canonicalPolicyTitle(section, title)
  return newestPolicyRow(policyRowsFor(list, section, canonical)) ?? legacyPolicyRow(list, section, canonical)
}

/** Row Quick Edit should overwrite, so saving never adds a second copy of a field. */
export function findPolicyContentForEdit<T extends PolicyRow>(
  items: T[] | null | undefined,
  section: PolicySection,
  title: string
): T | undefined {
  const list = Array.isArray(items) ? items : []
  const rows = policyRowsFor(list, section, canonicalPolicyTitle(section, title))
  return rows.find((r) => r.isActive !== false) ?? findPolicyContent(list, section, title) ?? rows[0]
}

export function createPolicySectionGetter(items: PolicyRow[], section: PolicySection) {
  return (title: string): string => String(findPolicyContent(items, section, title)?.content ?? '')
}

/**
 * Fold duplicate copies of a policy field into one row, keeping the latest content.
 * Groups with a deactivated row are left alone so Admin choices stay intact.
 */
export function mergeDuplicatePolicyContentItems<T extends PolicyRow>(items: T[]): T[] {
  if (!Array.isArray(items) || items.length === 0) return items
  const groups = new Map<string, T[]>()
  for (const item of items) {
    if (!item || !isPolicySection(item.section) || !titleKey(item.title)) continue
    const key = `${item.section}\u0000${titleKey(item.title)}`
    groups.set(key, [...(groups.get(key) || []), item])
  }
  const replaced = new Map<T, T>()
  const dropped = new Set<T>()
  for (const group of groups.values()) {
    if (group.length < 2 || group.some((r) => r.isActive === false)) continue
    const section = group[0].section as PolicySection
    const rows = policyRowsFor(group, section, canonicalPolicyTitle(section, String(group[0].title)))
    const winner = newestPolicyRow(rows)
    if (!winner) continue
    const [keeper, ...rest] = rows
    if (winner !== keeper) replaced.set(keeper, { ...keeper, content: winner.content, updatedAt: winner.updatedAt })
    for (const row of rest) dropped.add(row)
  }
  if (dropped.size === 0) return items
  return items.filter((i) => !dropped.has(i)).map((i) => replaced.get(i) ?? i)
}

type RefundPolicyContentRow = {
  id?: string
  section?: string
  title?: string
  content?: string
  type?: string
  order?: number
  isActive?: boolean
  createdAt?: Date | string
  updatedAt?: Date | string
}

/**
 * Upgrade known legacy Market S refund Section 4/5 copy (seal + delay email).
 * Inserts missing Section 5 rows. Custom Admin edits that are not exact legacy strings are kept.
 */
export function migrateMarketSRefundPolicyContentItems<T extends RefundPolicyContentRow>(
  items: T[]
): T[] {
  if (!Array.isArray(items) || items.length === 0) return items

  const now = new Date()
  const next = items.map((item) => {
    if (item.section !== 'refund') return item
    if (item.title === 'Section 4 Content' && item.content === MARKET_S_HYGIENE_REFUND_BODY_LEGACY) {
      return { ...item, content: MARKET_S_HYGIENE_REFUND_BODY, updatedAt: now }
    }
    if (item.title === 'Section 4 List' && item.content === MARKET_S_HYGIENE_REFUND_LIST_LEGACY) {
      return { ...item, content: MARKET_S_HYGIENE_REFUND_LIST, updatedAt: now }
    }
    if (item.title === 'Section 5 Content' && item.content === MARKET_S_PREORDER_REFUND_BODY_LEGACY) {
      return { ...item, content: MARKET_S_PREORDER_REFUND_BODY, updatedAt: now }
    }
    if (item.title === 'Section 5 List' && item.content === MARKET_S_PREORDER_REFUND_LIST_LEGACY) {
      return { ...item, content: MARKET_S_PREORDER_REFUND_LIST, updatedAt: now }
    }
    return item
  })

  const hasTitle = (title: string) =>
    next.some((i) => i.section === 'refund' && i.title === title)

  const ensure = (row: RefundPolicyContentRow) => {
    if (hasTitle(String(row.title))) return
    next.push({
      type: 'text',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      ...row,
    } as T)
  }

  ensure({
    id: 'refund-18',
    section: 'refund',
    title: 'Section 5 Title',
    content: MARKET_S_PREORDER_REFUND_TITLE,
    order: 18,
  })
  ensure({
    id: 'refund-18a',
    section: 'refund',
    title: 'Section 5 Content',
    content: MARKET_S_PREORDER_REFUND_BODY,
    order: 18.5,
  })
  ensure({
    id: 'refund-19',
    section: 'refund',
    title: 'Section 5 List',
    content: MARKET_S_PREORDER_REFUND_LIST,
    order: 19,
  })

  return next
}
