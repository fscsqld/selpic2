/**
 * Order handling time (payment confirmed → dispatch) for custom stickers and in-stock goods.
 * Orders are processed Monday–Friday, so a Friday order usually ships the following Tuesday.
 * Shared by merchant JSON-LD, /help and /terms so Google and customers see the same promise.
 */
export const ORDER_HANDLING_MIN_BUSINESS_DAYS = 1
export const ORDER_HANDLING_MAX_BUSINESS_DAYS = 2

const HANDLING_RANGE = `${ORDER_HANDLING_MIN_BUSINESS_DAYS}–${ORDER_HANDLING_MAX_BUSINESS_DAYS} business days`

export const ORDER_DISPATCH_LINE = `Orders are usually dispatched within ${HANDLING_RANGE} after payment is confirmed (including custom name stickers)`
export const ORDER_PROCESSING_DAYS_LINE = 'We process orders Monday to Friday'
export const ORDER_PREORDER_DISPATCH_LINE =
  'Pre-order items ship on or after the date shown on the product'
export const ORDER_TRANSIT_AFTER_DISPATCH_LINE =
  'Delivery times shown at checkout are estimates after dispatch'

export const HELP_SHIPPING_TIME_ANSWER =
  `We ship Australia-wide from Mansfield, QLD. ${ORDER_DISPATCH_LINE}. ${ORDER_PROCESSING_DAYS_LINE}. ` +
  `${ORDER_PREORDER_DISPATCH_LINE}. ${ORDER_TRANSIT_AFTER_DISPATCH_LINE} and can vary with carriers and public holidays.`

const CHECKOUT_TRANSIT_NOTE = 'Delivery times are estimates after dispatch.'

export const CHECKOUT_DISPATCH_NOTE = `Dispatched in ${HANDLING_RANGE} after payment. ${CHECKOUT_TRANSIT_NOTE}`
export const CHECKOUT_PREORDER_DISPATCH_NOTE = `${ORDER_PREORDER_DISPATCH_LINE}. ${CHECKOUT_TRANSIT_NOTE}`
export const CHECKOUT_MIXED_PREORDER_DISPATCH_NOTE = `In-stock items are dispatched in ${HANDLING_RANGE} after payment. ${CHECKOUT_PREORDER_DISPATCH_NOTE}`

type CheckoutShippingOptionLike = { id?: string; type?: string } | null | undefined

function isDeliveryOption(option: CheckoutShippingOptionLike): boolean {
  if (!option) return false
  return option.type !== 'pickup' && option.id !== 'local-pickup' && option.id !== 'click-collect-mansfield'
}

/**
 * Dispatch note under the checkout shipping options, or null when it does not apply.
 * Expanded list: shown if any delivery option is listed. Collapsed: only for a selected delivery option.
 */
export function getCheckoutDispatchNote(input: {
  selected: CheckoutShippingOptionLike
  options: CheckoutShippingOptionLike[]
  expanded: boolean
  preorderLineCount: number
  lineCount: number
}): string | null {
  const visible = input.expanded ? input.options || [] : [input.selected]
  if (!visible.some(isDeliveryOption)) return null
  if (input.preorderLineCount <= 0) return CHECKOUT_DISPATCH_NOTE
  return input.preorderLineCount < input.lineCount
    ? CHECKOUT_MIXED_PREORDER_DISPATCH_NOTE
    : CHECKOUT_PREORDER_DISPATCH_NOTE
}

/** /terms splits list rows on ", ", so no item here may contain a comma. */
export const TERMS_DISPATCH_ITEMS = [
  ORDER_DISPATCH_LINE,
  ORDER_PROCESSING_DAYS_LINE,
  ORDER_PREORDER_DISPATCH_LINE,
  ORDER_TRANSIT_AFTER_DISPATCH_LINE,
]

export const TERMS_ORDER_PROCESSING_ITEMS = [
  'All orders are subject to acceptance and availability',
  'We reserve the right to refuse or cancel orders',
  'Order confirmation will be sent via email',
  ...TERMS_DISPATCH_ITEMS,
]

export const TERMS_ORDER_PROCESSING_LIST = TERMS_ORDER_PROCESSING_ITEMS.join(', ')

const LEGACY_TERMS_DISPATCH_ITEMS = [
  'Processing time: 1-3 business days',
  'Market S items usually prepare for dispatch promptly once paid; custom name stickers may need production time after proof approval; pre-order items ship on or after the date shown on the product',
]

const DAY_MS = 24 * 60 * 60 * 1000
/** Brisbane is UTC+10 all year (no daylight saving). */
const BRISBANE_OFFSET_MS = 10 * 60 * 60 * 1000

function brisbaneDayNumber(now: Date): number {
  return Math.floor((now.getTime() + BRISBANE_OFFSET_MS) / DAY_MS)
}

function parseIsoDayNumber(value: string | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '').trim())
  if (!m) return null
  const [year, month, day] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
  const ms = Date.UTC(year, month, day)
  const d = new Date(ms)
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month || d.getUTCDate() !== day) return null
  return Math.round(ms / DAY_MS)
}

/** Monday–Friday days after today (Brisbane) up to and including `isoDate`. Null when unparseable. */
export function businessDaysUntil(isoDate: string | undefined, now: Date = new Date()): number | null {
  const target = parseIsoDayNumber(isoDate)
  if (target === null) return null
  const today = brisbaneDayNumber(now)
  const span = target - today
  if (span <= 0) return 0
  let count = Math.floor(span / 7) * 5
  for (let i = 1; i <= span % 7; i++) {
    const weekday = new Date((today + i) * DAY_MS).getUTCDay()
    if (weekday !== 0 && weekday !== 6) count++
  }
  return count
}

function isOrderProcessingListRow(item: { section?: string; title?: string } | null | undefined) {
  const title = String(item?.title || '').trim().toLowerCase()
  return item?.section === 'terms' && (title === 'order processing list' || title === 'order processing 목록')
}

/** Replace only known legacy dispatch wording; other Admin-edited items are kept. */
export function migrateLegacyTermsDispatchContentItems<
  T extends { section?: string; title?: string; content?: string },
>(items: T[] | undefined): T[] {
  if (!Array.isArray(items)) return []
  return items.map((item) => {
    if (!isOrderProcessingListRow(item)) return item
    const parts = String(item.content || '').split(', ')
    if (!parts.some((part) => LEGACY_TERMS_DISPATCH_ITEMS.includes(part.trim()))) return item
    let inserted = false
    const next: string[] = []
    for (const part of parts) {
      if (!LEGACY_TERMS_DISPATCH_ITEMS.includes(part.trim())) {
        next.push(part)
      } else if (!inserted) {
        next.push(...TERMS_DISPATCH_ITEMS)
        inserted = true
      }
    }
    return { ...item, content: next.join(', ') }
  })
}
