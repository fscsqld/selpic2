import type { OrderRecord } from '@/lib/store'
import { shouldSendCustomerOrderEmail } from '@/lib/orders/customerOrderEmailPolicy'
import { normalizeCheckoutEmail } from '@/lib/orders/storefrontCheckoutIdentity'

export const REVIEW_NAME_MAX = 40
export const REVIEW_COMMENT_MAX = 200
export const REVIEW_STATUSES = ['pending', 'published', 'hidden'] as const

export type ProductReviewStatus = (typeof REVIEW_STATUSES)[number]

export type ProductReviewRecord = {
  id: string
  productId: string
  orderId: string
  customerEmail: string
  displayName: string
  rating: number
  comment: string
  status: ProductReviewStatus
  createdAt: string
  publishedAt?: string | null
}

export type PublicProductReview = {
  id: string
  displayName: string
  rating: number
  comment: string
  createdAt: string
}

export type ProductReviewSummary = {
  average: number
  count: number
  reviews: PublicProductReview[]
}

const COMPLETE_STATUSES = new Set(['collected', 'delivered'])

export function normalizeReviewEmail(value: unknown): string {
  return normalizeCheckoutEmail(typeof value === 'string' ? value : '')
}

/** Reviews are written only by a signed-in customer whose session email matches the order. */
export function memberCanWriteOrderReview(sessionEmail: unknown, orderEmail: unknown): boolean {
  const session = normalizeReviewEmail(sessionEmail)
  const order = normalizeReviewEmail(orderEmail)
  return Boolean(session) && session === order
}

export function parseReviewRating(value: unknown): number | null {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(numeric) || numeric < 1 || numeric > 5) return null
  return numeric
}

export function sanitizeReviewDisplayName(value: unknown): string {
  const cleaned = String(value || '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.slice(0, REVIEW_NAME_MAX)
}

export function sanitizeReviewComment(value: unknown): string {
  return String(value || '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, REVIEW_COMMENT_MAX)
}

export function defaultReviewDisplayName(customerName: unknown): string {
  const first = String(customerName || '')
    .trim()
    .split(/\s+/)[0]
  return sanitizeReviewDisplayName(first) || 'Selpic customer'
}

export function isProductReviewStatus(value: unknown): value is ProductReviewStatus {
  return REVIEW_STATUSES.includes(value as ProductReviewStatus)
}

export function orderCanLeaveReview(
  order: Pick<OrderRecord, 'status' | 'platformSource' | 'items'> | null | undefined
): boolean {
  if (!order) return false
  if (!shouldSendCustomerOrderEmail(order)) return false
  if (!COMPLETE_STATUSES.has(String(order.status || ''))) return false
  return Array.isArray(order.items) && order.items.some((item) => String(item?.productId || '').trim())
}

export function orderContainsProduct(
  order: Pick<OrderRecord, 'items'> | null | undefined,
  productId: string
): boolean {
  const id = String(productId || '').trim()
  if (!id || !order || !Array.isArray(order.items)) return false
  return order.items.some((item) => String(item?.productId || '').trim() === id)
}

export function uniqueOrderProductIds(order: Pick<OrderRecord, 'items'> | null | undefined): string[] {
  if (!order || !Array.isArray(order.items)) return []
  const seen = new Set<string>()
  const ids: string[] = []
  for (const item of order.items) {
    const id = String(item?.productId || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

export function aggregatePublishedReviews(
  rows: Array<Pick<ProductReviewRecord, 'id' | 'displayName' | 'rating' | 'comment' | 'createdAt' | 'status'>>
): ProductReviewSummary {
  const published = rows.filter((row) => row.status === 'published' && parseReviewRating(row.rating))
  const reviews = published
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((row) => ({
      id: row.id,
      displayName: sanitizeReviewDisplayName(row.displayName) || 'Selpic customer',
      rating: parseReviewRating(row.rating) || 0,
      comment: sanitizeReviewComment(row.comment),
      createdAt: row.createdAt,
    }))
  const count = reviews.length
  const average =
    count === 0 ? 0 : Math.round((reviews.reduce((sum, row) => sum + row.rating, 0) / count) * 10) / 10
  return { average, count, reviews }
}

export function isMissingProductReviewsTable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = 'code' in error ? String((error as { code?: unknown }).code || '') : ''
  const message = 'message' in error ? String((error as { message?: unknown }).message || '') : ''
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /product_reviews/i.test(message) && /does not exist|schema cache/i.test(message)
  )
}
