import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  canonicalPolicyTitle,
  createPolicySectionGetter,
  findPolicyContent,
  findPolicyContentForEdit,
  mergeDuplicatePolicyContentItems,
  type PolicySection,
} from './policyPageContent'

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')

const row = (id: string, title: string, content: string, day: number, extra: object = {}) => ({
  id,
  section: 'terms',
  title,
  content,
  order: Number(id.replace(/\D/g, '')) || 1,
  isActive: true,
  updatedAt: new Date(Date.UTC(2026, 11, day)),
  ...extra,
})

const original = row('r2', 'Terms and Conditions Subtitle', 'Last updated: 9 November 2026', 1)
const copy = row('r44', 'Terms and Conditions subtitle', 'Last updated: December 31, 2026', 31)

describe('policy content lookup', () => {
  it('shows the latest edit when Quick Edit left a copy', () => {
    expect(createPolicySectionGetter([original, copy], 'terms')('Terms and Conditions 부제목')).toBe(copy.content)
    expect(findPolicyContentForEdit([copy, original], 'terms', 'Terms and Conditions subtitle')).toBe(original)
    const later = { ...original, content: 'Later', updatedAt: '2027-01-02T00:00:00Z' }
    expect(findPolicyContent([later, copy], 'terms', original.title)?.content).toBe('Later')
  })

  it('matches casing differences and prefers the exact title on ties', () => {
    const stored = row('r16', 'SELPIC Rights Title', "SELPIC's Rights", 1)
    expect(createPolicySectionGetter([stored], 'terms')('Selpic Rights 제목')).toBe("SELPIC's Rights")
    const tie = { ...copy, updatedAt: original.updatedAt }
    expect(findPolicyContent([tie, original], 'terms', original.title)).toBe(original)
  })

  it('keeps sections apart and ignores unrelated legacy rows', () => {
    const rows = [
      row('r1', 'Contact Email', 'terms@example.com', 5),
      row('r2', 'Your Rights List', 'old', 9, { section: 'privacy' }),
      row('r3', 'Access and Correction List', 'current', 1, { section: 'privacy' }),
    ]
    expect(findPolicyContent(rows, 'privacy', 'Contact Email')).toBeUndefined()
    expect(findPolicyContent(rows, 'privacy', 'Your Rights 목록')?.content).toBe('current')
  })

  it('handles legacy, empty and deactivated rows', () => {
    const legacy = row('r1', 'Terms and Conditions 부제목', 'legacy', 1)
    expect(findPolicyContent([legacy], 'terms', original.title)).toBe(legacy)
    expect(findPolicyContentForEdit([legacy], 'terms', original.title)).toBe(legacy)
    const off = { ...original, isActive: false }
    expect(findPolicyContent([off], 'terms', original.title)).toBeUndefined()
    expect(findPolicyContentForEdit([off], 'terms', original.title)).toBe(off)
    expect(findPolicyContentForEdit([], 'terms', original.title)).toBeUndefined()
    expect(findPolicyContent(null, 'terms', original.title)).toBeUndefined()
  })
})

describe('mergeDuplicatePolicyContentItems', () => {
  it('folds a newer copy into the original row', () => {
    const merged = mergeDuplicatePolicyContentItems([original, copy])
    expect(merged).toEqual([{ ...original, content: copy.content, updatedAt: copy.updatedAt }])
    expect(mergeDuplicatePolicyContentItems(merged)).toBe(merged)
  })

  it('drops an older copy and leaves other sections and deactivated rows alone', () => {
    const older = row('r44', 'Section 3 list', 'a | b', 1, { section: 'refund' })
    const kept = row('r9', 'Section 3 List', 'a, b', 2, { section: 'refund' })
    expect(mergeDuplicatePolicyContentItems([older, kept])).toEqual([kept])
    const about = [row('r1', 'Hero Title', 'a', 1, { section: 'about' }), row('r2', 'hero title', 'b', 2, { section: 'about' })]
    expect(mergeDuplicatePolicyContentItems(about)).toBe(about)
    const off = [{ ...original, isActive: false }, copy]
    expect(mergeDuplicatePolicyContentItems(off)).toBe(off)
  })
})

describe('Admin policy Quick Edit', () => {
  const admin = read('app/admin/content/page.tsx')
  const cards = admin.match(/<QuickEditCard[\s\S]*?\/>/g) || []
  const pages: Record<PolicySection, string> = {
    terms: 'app/terms/TermsClient.tsx',
    privacy: 'app/privacy/PrivacyClient.tsx',
    refund: 'app/refund/RefundClient.tsx',
  }

  it.each(Object.keys(pages) as PolicySection[])('%s fields read and save what the page shows', (section) => {
    const page = read(pages[section])
    expect(page).toContain(`'${section}')`)
    const shown = new Set([...page.matchAll(/getContent\('([^']+)'\)/g)].map((m) => canonicalPolicyTitle(section, m[1])))
    const mine = cards.filter((c) => c.includes(`section="${section}"`))
    expect(mine.length).toBeGreaterThan(10)
    for (const card of mine) {
      const title = card.match(/\btitle="([^"]+)"/)?.[1] || ''
      expect(shown.has(title), title).toBe(true)
      const lookups = [...card.matchAll(/findPolicyContent\(contentItems, '(\w+)', '([^']+)'\)/g)]
      expect(lookups.map((m) => [m[1], m[2]]), title).toEqual([[section, title], [section, title]])
    }
  })
})
