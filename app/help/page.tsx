'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Header from '@/components/Header'
import Link from 'next/link'
import {
  ChevronDown,
  Copy,
  Check,
  CreditCard,
  Mail,
  Package,
  Phone,
  Search,
  Tag,
  Truck,
} from 'lucide-react'
import { COMPANY_CONTACT } from '@/lib/companyLegal'
import {
  HELP_FAQ_CATEGORIES,
  HELP_FAQ_ITEMS,
  helpFaqAnswerText,
  type HelpFaqAnswerPart,
  type HelpFaqCategoryId,
  type HelpFaqItem,
} from '@/lib/helpFaqContent'

const CATEGORY_ICONS: Record<HelpFaqCategoryId, typeof Package> = {
  'market-s-masks': Package,
  'name-stickers': Tag,
  'payments-accounts': CreditCard,
  'shipping-delivery-issues': Truck,
}

const CATEGORIES = HELP_FAQ_CATEGORIES.map((category) => ({
  ...category,
  Icon: CATEGORY_ICONS[category.id],
}))

function matchesQuery(item: HelpFaqItem, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return `${item.q} ${item.searchText} ${helpFaqAnswerText(item)}`.toLowerCase().includes(q)
}

function HelpFaqAnswer({ parts }: { parts: HelpFaqAnswerPart[] }) {
  return (
    <>
      {parts.map((part, index) =>
        typeof part === 'string' ? (
          <span key={index}>{part}</span>
        ) : (
          <Link
            key={`${part.href}-${part.label}-${index}`}
            href={part.href}
            className="font-medium text-emerald-700 underline"
          >
            {part.label}
          </Link>
        )
      )}
    </>
  )
}

function CopyLinkButton({ faqId }: { faqId: string }) {
  const [copied, setCopied] = useState(false)

  const onCopy = useCallback(async () => {
    const url = `${window.location.origin}/help#${faqId}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Fallback for older browsers
      window.prompt('Copy this help link:', url)
    }
  }, [faqId])

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        void onCopy()
      }}
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-emerald-300 hover:text-emerald-800"
      aria-label={`Copy direct link to ${faqId}`}
      title="Copy direct link"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? 'Copied' : 'Copy link'}
    </button>
  )
}

export default function HelpCenterPage() {
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<HelpFaqCategoryId | 'all'>('all')
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set())

  const filtered = useMemo(() => {
    return HELP_FAQ_ITEMS.filter((item) => {
      if (activeCategory !== 'all' && item.categoryId !== activeCategory) return false
      return matchesQuery(item, query)
    })
  }, [activeCategory, query])

  const grouped = useMemo(() => {
    return CATEGORIES.map((cat) => ({
      ...cat,
      items: filtered.filter((item) => item.categoryId === cat.id),
    })).filter((cat) => cat.items.length > 0)
  }, [filtered])

  const openFaqFromHash = useCallback((hash: string) => {
    const id = hash.replace(/^#/, '').trim()
    if (!id || !HELP_FAQ_ITEMS.some((f) => f.id === id)) return
    const item = HELP_FAQ_ITEMS.find((f) => f.id === id)
    if (item) setActiveCategory(item.categoryId)
    setOpenIds((prev) => new Set(prev).add(id))
    window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.location.hash) openFaqFromHash(window.location.hash)
    const onHash = () => openFaqFromHash(window.location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [openFaqFromHash])

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const jumpCategory = (id: HelpFaqCategoryId | 'all') => {
    setActiveCategory(id)
    setQuery('')
    if (id === 'all') return
    window.requestAnimationFrame(() => {
      document.getElementById(`help-cat-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  return (
    <div className="min-h-screen bg-white">
      <Header />
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <h1 className="mb-2 font-playfair text-3xl font-bold text-slate-900">
          Selpic Help Centre
        </h1>
        <p className="mb-6 text-slate-600">
          Answers about Market S mask packs and care products, shipping, returns, payments, and
          custom name stickers.
        </p>

        <div className="mb-4">
          <label htmlFor="help-search" className="sr-only">
            Search help topics
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="help-search"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActiveCategory('all')
              }}
              placeholder="Search help topics… (e.g. AICIS, tracking, refund)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 outline-none ring-emerald-500/30 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:ring-2"
            />
          </div>
        </div>

        <div className="mb-8 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => jumpCategory('all')}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeCategory === 'all'
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
            }`}
          >
            All topics
          </button>
          {CATEGORIES.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => jumpCategory(id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeCategory === id
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden />
              {label}
            </button>
          ))}
        </div>

        {grouped.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-6 text-sm text-amber-950">
            No topics matched “{query}”. Try another keyword, or email{' '}
            <a className="font-semibold underline" href={`mailto:${COMPANY_CONTACT.email}`}>
              {COMPANY_CONTACT.email}
            </a>
            .
          </div>
        ) : (
          <div className="space-y-10">
            {grouped.map(({ id, label, Icon, items }) => (
              <section key={id} id={`help-cat-${id}`} className="scroll-mt-24">
                <div className="mb-3 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <h2 className="text-lg font-semibold text-slate-900">{label}</h2>
                </div>
                <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
                  {items.map((item) => {
                    const open = openIds.has(item.id)
                    return (
                      <div key={item.id} id={item.id} className="scroll-mt-28 bg-white">
                        <div className="flex items-start gap-2 px-3 py-2 sm:px-4">
                          <button
                            type="button"
                            onClick={() => toggle(item.id)}
                            className="flex min-w-0 flex-1 items-start gap-2 py-2 text-left"
                            aria-expanded={open}
                            aria-controls={`${item.id}-panel`}
                          >
                            <ChevronDown
                              className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                                open ? 'rotate-180' : ''
                              }`}
                              aria-hidden
                            />
                            <span className="text-base font-semibold text-slate-900">{item.q}</span>
                          </button>
                          <div className="pt-2">
                            <CopyLinkButton faqId={item.id} />
                          </div>
                        </div>
                        <div
                          id={`${item.id}-panel`}
                          hidden={!open}
                          className="border-t border-slate-100 px-4 pb-4 pl-10 text-sm leading-relaxed text-slate-700 sm:pl-11"
                        >
                          <HelpFaqAnswer parts={item.answer} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        <aside className="mt-12 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-6">
          <h2 className="text-lg font-semibold text-emerald-950">Still need help?</h2>
          <p className="mt-2 text-sm leading-relaxed text-emerald-900/90">
            Reach out to our Mansfield, QLD team. We ship Australia-wide and can help with Market S
            orders, stickers, shipping, and returns.
          </p>
          <div className="mt-4 flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <a
              href={`mailto:${COMPANY_CONTACT.email}`}
              className="inline-flex items-center gap-2 font-semibold text-emerald-900 underline"
            >
              <Mail className="h-4 w-4" aria-hidden />
              {COMPANY_CONTACT.email}
            </a>
            <a
              href={`tel:${COMPANY_CONTACT.phone.replace(/\s/g, '')}`}
              className="inline-flex items-center gap-2 font-semibold text-emerald-900 underline"
            >
              <Phone className="h-4 w-4" aria-hidden />
              {COMPANY_CONTACT.phone}
            </a>
            <Link href="/contact" className="font-semibold text-emerald-800 underline">
              Contact page
            </Link>
          </div>
          <p className="mt-3 text-xs text-emerald-800/80">{COMPANY_CONTACT.address}</p>
        </aside>
      </main>
    </div>
  )
}
