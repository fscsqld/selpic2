import 'server-only'

import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/admin'
import {
  aggregatePublishedReviews,
  isMissingProductReviewsTable,
  isProductReviewStatus,
  type ProductReviewRecord,
  type ProductReviewStatus,
  type ProductReviewSummary,
} from '@/lib/productReviews'

type ReviewRow = {
  id: string
  product_id: string
  order_id: string
  customer_email: string
  display_name: string
  rating: number
  comment: string
  status: string
  created_at: string
  published_at: string | null
}

function mapRow(row: ReviewRow): ProductReviewRecord | null {
  if (!isProductReviewStatus(row.status)) return null
  return {
    id: row.id,
    productId: row.product_id,
    orderId: row.order_id,
    customerEmail: row.customer_email,
    displayName: row.display_name,
    rating: row.rating,
    comment: row.comment || '',
    status: row.status,
    createdAt: row.created_at,
    publishedAt: row.published_at,
  }
}

export async function readPublishedProductReviews(productId: string): Promise<{
  available: boolean
  summary: ProductReviewSummary
}> {
  const empty = { average: 0, count: 0, reviews: [] }
  if (!isSupabaseConfigured()) return { available: false, summary: empty }

  const sb = getSupabaseAdmin()
  const { data, error } = await sb
    .from('product_reviews')
    .select('id, product_id, order_id, customer_email, display_name, rating, comment, status, created_at, published_at')
    .eq('product_id', productId)
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    if (isMissingProductReviewsTable(error)) return { available: false, summary: empty }
    throw error
  }

  const rows = ((data || []) as ReviewRow[]).map(mapRow).filter((row): row is ProductReviewRecord => !!row)
  return { available: true, summary: aggregatePublishedReviews(rows) }
}

export async function readOrderProductReviews(orderId: string): Promise<{
  available: boolean
  reviews: ProductReviewRecord[]
}> {
  if (!isSupabaseConfigured()) return { available: false, reviews: [] }
  const sb = getSupabaseAdmin()
  const { data, error } = await sb
    .from('product_reviews')
    .select('id, product_id, order_id, customer_email, display_name, rating, comment, status, created_at, published_at')
    .eq('order_id', orderId)
    .order('created_at', { ascending: false })

  if (error) {
    if (isMissingProductReviewsTable(error)) return { available: false, reviews: [] }
    throw error
  }

  return {
    available: true,
    reviews: ((data || []) as ReviewRow[]).map(mapRow).filter((row): row is ProductReviewRecord => !!row),
  }
}

export async function insertPendingProductReview(input: {
  productId: string
  orderId: string
  customerEmail: string
  displayName: string
  rating: number
  comment: string
}): Promise<{ ok: true; review: ProductReviewRecord } | { ok: false; code: 'duplicate' | 'unavailable' }> {
  if (!isSupabaseConfigured()) return { ok: false, code: 'unavailable' }
  const sb = getSupabaseAdmin()
  const { data, error } = await sb
    .from('product_reviews')
    .insert({
      product_id: input.productId,
      order_id: input.orderId,
      customer_email: input.customerEmail,
      display_name: input.displayName,
      rating: input.rating,
      comment: input.comment,
      status: 'pending',
    })
    .select('id, product_id, order_id, customer_email, display_name, rating, comment, status, created_at, published_at')
    .maybeSingle()

  if (error) {
    if (isMissingProductReviewsTable(error)) return { ok: false, code: 'unavailable' }
    if (error.code === '23505') return { ok: false, code: 'duplicate' }
    throw error
  }

  const review = data ? mapRow(data as ReviewRow) : null
  if (!review) throw new Error('Review insert returned no row')
  return { ok: true, review }
}

export async function listAdminProductReviews(status?: ProductReviewStatus | 'all'): Promise<{
  available: boolean
  reviews: ProductReviewRecord[]
}> {
  if (!isSupabaseConfigured()) return { available: false, reviews: [] }
  const sb = getSupabaseAdmin()
  let query = sb
    .from('product_reviews')
    .select('id, product_id, order_id, customer_email, display_name, rating, comment, status, created_at, published_at')
    .order('created_at', { ascending: false })
    .limit(200)

  if (status && status !== 'all') {
    query = query.eq('status', status)
  }

  const { data, error } = await query
  if (error) {
    if (isMissingProductReviewsTable(error)) return { available: false, reviews: [] }
    throw error
  }

  return {
    available: true,
    reviews: ((data || []) as ReviewRow[]).map(mapRow).filter((row): row is ProductReviewRecord => !!row),
  }
}

export async function updateProductReviewStatus(
  id: string,
  status: ProductReviewStatus
): Promise<ProductReviewRecord | null> {
  if (!isSupabaseConfigured()) return null
  const sb = getSupabaseAdmin()
  const patch: { status: ProductReviewStatus; published_at?: string | null } = { status }
  if (status === 'published') patch.published_at = new Date().toISOString()
  if (status !== 'published') patch.published_at = null

  const { data, error } = await sb
    .from('product_reviews')
    .update(patch)
    .eq('id', id)
    .select('id, product_id, order_id, customer_email, display_name, rating, comment, status, created_at, published_at')
    .maybeSingle()

  if (error) {
    if (isMissingProductReviewsTable(error)) return null
    throw error
  }
  return data ? mapRow(data as ReviewRow) : null
}
