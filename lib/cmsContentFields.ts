/**
 * Which CMS content rows the storefront actually reads, and how Admin should edit them.
 * Pages look rows up by fixed titles, so any other title has no effect.
 * Keep in sync with the page readers (covered by lib/cmsAdminSyncFixes.test.ts).
 */
import { ABOUT_TITLE_ALIASES } from './aboutPageContent'
import {
  PRIVACY_TITLE_ALIASES,
  REFUND_TITLE_ALIASES,
  TERMS_TITLE_ALIASES,
  canonicalPolicyTitle,
  isPolicySection,
} from './policyPageContent'
import { FOOTER_HELP_LINK_SLOTS, FOOTER_QUICK_LINK_SLOTS } from './storefrontFooterLinks'

type ContentRow = { section?: string; title?: string }

const slotTitles = (prefix: string, slots: { index: number }[]) =>
  slots.flatMap((slot) => [`${prefix} ${slot.index} Label`, `${prefix} ${slot.index} URL`])

const SECONDARY_ABOUT_TITLES = [
  'Hero Customize Button',
  'Hero Customize Button Link',
  'CTA Start Creating Button',
  'CTA Start Creating Button Link',
]

const ALIASES: Record<string, Record<string, string>> = {
  privacy: PRIVACY_TITLE_ALIASES,
  terms: TERMS_TITLE_ALIASES,
  refund: REFUND_TITLE_ALIASES,
  about: {
    ...ABOUT_TITLE_ALIASES,
    'Hero Customize 버튼': 'Hero Customize Button',
    'Hero Customize 버튼 링크': 'Hero Customize Button Link',
    'CTA Start Creating 버튼': 'CTA Start Creating Button',
    'CTA Start Creating 버튼 링크': 'CTA Start Creating Button Link',
  },
  'how-it-works': {
    'How It Works 제목': 'How It Works Title',
    'How It Works 부제목': 'How It Works Subtitle',
    '1단계 제목': 'Step 1 Title',
    '1단계 설명': 'Step 1 Description',
    '2단계 제목': 'Step 2 Title',
    '2단계 설명': 'Step 2 Description',
    '3단계 제목': 'Step 3 Title',
    '3단계 설명': 'Step 3 Description',
  },
}

const aliasValues = (section: string) => Array.from(new Set(Object.values(ALIASES[section] || {})))

const KNOWN_TITLES: Record<string, string[]> = {
  header: [
    'Company Name',
    'Logo Image',
    'Home Link',
    'Login Button',
    'Cart Button',
    'Search Button Enabled',
    'Language Selector Enabled',
  ],
  'how-it-works': aliasValues('how-it-works'),
  footer: [
    'Company Name',
    'Company Description',
    'Quick Links Title',
    ...slotTitles('Quick Links Item', FOOTER_QUICK_LINK_SLOTS),
    'Help/Useful Links Title',
    ...slotTitles('Help Links Item', FOOTER_HELP_LINK_SLOTS),
    'Newsletter Title',
    'Newsletter Description',
    'Copyright Information',
  ],
  about: aliasValues('about'),
  privacy: [...aliasValues('privacy'), 'FIRST LIST', 'SECOND LIST', 'THIRD LIST', 'FOURTH LIST', 'Contact Email', 'Contact Phone', 'Contact Address'],
  terms: [...aliasValues('terms'), 'Contact Email', 'Contact Phone', 'Contact Address'],
  refund: [
    'Refund Policy Title',
    'Refund Policy Intro',
    ...[1, 2, 3, 4, 5].flatMap((n) => [`Section ${n} Title`, `Section ${n} Content`, `Section ${n} List`]),
    'Contact Title',
    'Contact Email',
    'Contact Hours',
  ],
}

/** Rows the page simply leaves out when missing, instead of showing default text. */
const OPTIONAL_TITLES: Record<string, string[]> = {
  privacy: [
    'Information We Collect Description',
    'FIRST LIST',
    'SECOND LIST',
    'THIRD LIST',
    'FOURTH LIST',
    'How We Collect Information Description',
    'How We Collect Information Description 2',
    'Purpose of Collection and Use Description',
    'Direct Marketing Description',
    'Disclosure to Third Parties Description',
    'Disclosure to Third Parties Description 2',
    'Data Security Description',
    'Access and Correction List',
    'Making a Complaint Description',
    'Contact Information Description',
  ],
  terms: [
    'Permitted Uses List',
    'Prohibited Uses Content',
    'Prohibited Uses List',
    'Order Processing List',
    'Payment Terms List',
    'User Content List',
    'Limitation of Liability List',
    'Limitation of Liability Content 2',
    'Limitation of Liability List 2',
    'Refund Process List',
    'Governing Law Content',
    'Governing Law List',
  ],
  refund: [1, 2, 3].flatMap((n) => [`Section ${n} Content`, `Section ${n} List`]),
  about: SECONDARY_ABOUT_TITLES,
  footer: slotTitles('Quick Links Item', FOOTER_QUICK_LINK_SLOTS.filter((slot) => !slot.label && !slot.url)),
}

const RESERVED_TITLES: Record<string, string[]> = {
  footer: ['Instagram Link', 'Facebook Link', 'Twitter Link'],
}

const key = (title: unknown) => String(title ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

/** Sections whose rows are read by the storefront and managed in the content list. */
export function isManagedCmsContentSection(section: string): boolean {
  return Object.prototype.hasOwnProperty.call(KNOWN_TITLES, section)
}

export function knownCmsContentTitles(section: string): string[] {
  return isManagedCmsContentSection(section) ? KNOWN_TITLES[section] : []
}

/** Canonical title for a row, or null when no page reads it. */
export function resolveCmsContentTitle(section: string, title: string): string | null {
  const known = knownCmsContentTitles(section)
  const raw = String(title ?? '')
  const alias = ALIASES[section]?.[raw]
  if (typeof alias === 'string') return alias
  if (isPolicySection(section)) {
    const wanted = key(canonicalPolicyTitle(section, raw))
    return known.find((t) => key(t) === wanted) ?? null
  }
  return known.includes(raw) ? raw : null
}

export type CmsContentUsage = 'used' | 'reserved' | 'unused'

export function cmsContentUsage(section: string, title: string): CmsContentUsage {
  if (resolveCmsContentTitle(section, title)) return 'used'
  return RESERVED_TITLES[section]?.includes(title) ? 'reserved' : 'unused'
}

/** Known fields in a section that have no row yet. */
export function missingCmsContentTitles(items: ContentRow[], section: string): string[] {
  const present = new Set(
    items.filter((i) => i.section === section).map((i) => resolveCmsContentTitle(section, i.title || ''))
  )
  return knownCmsContentTitles(section).filter((t) => !present.has(t))
}

export type CmsContentFieldShape = {
  type: 'text' | 'link' | 'button' | 'image'
  showContent: boolean
  showLink: boolean
  showMedia: boolean
  showActive: boolean
  allowEmpty: boolean
  contentLabel: string
  linkLabel: string
  hint: string
}

/** Controls that have an effect for this row. Hidden values stay stored as they are. */
export function cmsContentFieldShape(section: string, title: string): CmsContentFieldShape {
  const base: CmsContentFieldShape = {
    type: 'text',
    showContent: true,
    showLink: false,
    showMedia: false,
    showActive: true,
    allowEmpty: false,
    contentLabel: 'Content',
    linkLabel: 'Link URL',
    hint: '',
  }
  const link: CmsContentFieldShape = { ...base, type: 'link', showContent: false, showLink: true }
  const t = resolveCmsContentTitle(section, title)
  if (!t) {
    return cmsContentUsage(section, title) === 'reserved'
      ? { ...link, hint: 'Reserved for future use. The storefront does not show this link yet.' }
      : { ...base, allowEmpty: true, hint: 'No storefront page reads this row, so edits here are not shown.' }
  }
  const allowEmpty = Boolean(OPTIONAL_TITLES[section]?.includes(t))
  if (section === 'header') {
    if (t === 'Logo Image') {
      return {
        ...base,
        type: 'image',
        showContent: false,
        showLink: true,
        showMedia: true,
        linkLabel: 'Footer Logo Link URL',
        hint: 'The header logo always links to the homepage. This link is used only by the footer logo.',
      }
    }
    if (t === 'Login Button' || t === 'Cart Button') {
      return { ...link, type: 'button', hint: 'The header shows an icon and uses only this link.' }
    }
    if (t === 'Home Link') {
      return { ...link, hint: 'The header logo always links to the homepage. This link is used only if the header fails to load.' }
    }
    if (t === 'Company Name') {
      return { ...base, showActive: false, hint: 'Shown in the header when the logo image is off. The header always uses this value.' }
    }
    return { ...base, type: 'button', contentLabel: 'Enabled (true or false)' }
  }
  if (section === 'footer') {
    if (t.endsWith(' URL')) return { ...link, allowEmpty }
    if (t === 'Copyright Information') {
      return { ...base, contentLabel: 'Copyright company name', hint: 'Shown as "© [year] [company name]. All rights reserved."' }
    }
    if (t === 'Company Name') return { ...base, hint: 'Shown in the footer only when the logo image is off.' }
  }
  if (section === 'about' && t.endsWith(' Link')) return { ...link, allowEmpty }
  return { ...base, allowEmpty }
}

/** What visitors see after this row is deactivated or deleted. Empty when nothing changes. */
export function cmsContentRemovalEffect(section: string, title: string, action: 'deactivate' | 'delete'): string {
  const t = resolveCmsContentTitle(section, title)
  if (!t) return ''
  if (section === 'header') {
    if (t === 'Company Name') {
      return action === 'delete'
        ? 'The header will fall back to the default company name.'
        : 'The header keeps using this company name even when the row is inactive.'
    }
    if (t === 'Logo Image') return 'The header and footer will show the company name as text.'
    if (t === 'Login Button') return 'The login icon stays visible and falls back to /login.'
    if (t === 'Cart Button') return 'The cart icon stays visible and falls back to /cart.'
    if (t.endsWith(' Enabled')) return 'This header feature will be turned off.'
  }
  if (section === 'refund' && action === 'delete' && t.startsWith('Section 5 ')) {
    return 'This row is restored with its default text the next time content loads.'
  }
  if (OPTIONAL_TITLES[section]?.includes(t)) return 'This item will be hidden on the page.'
  if (section === 'footer' && t.includes(' Links Item ')) return `The footer will fall back to its default ${t.endsWith(' URL') ? 'link' : 'label'}.`
  return 'The page will fall back to its default text.'
}

/** Keep decimal order values such as 0.5 and 18.5. */
export function normalizeCmsContentOrder(order: unknown, fallback = 1): number {
  if (order === '' || order == null) return fallback
  const n = Number(order)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}
