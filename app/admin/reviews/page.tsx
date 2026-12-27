'use client'

import { useCallback, useEffect, useState } from 'react'
import { Star } from 'lucide-react'
import AdminRoute from '@/components/AdminRoute'
import AdminPageHeader from '@/components/AdminPageHeader'
import { logAdminActivity } from '@/lib/logAdminActivity'
import type { ProductReviewRecord, ProductReviewStatus } from '@/lib/productReviews'

const FILTERS: Array<ProductReviewStatus | 'all'> = ['pending', 'published', 'hidden', 'all']

export default function AdminReviewsPage() {
  const [filter, setFilter] = useState<ProductReviewStatus | 'all'>('pending')
  const [reviews, setReviews] = useState<ProductReviewRecord[]>([])
  const [available, setAvailable] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/admin/reviews?status=${encodeURIComponent(filter)}`, {
        credentials: 'include',
        cache: 'no-store',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'Failed to load reviews.')
        setReviews([])
        return
      }
      setAvailable(data.available !== false)
      setReviews(Array.isArray(data.reviews) ? data.reviews : [])
    } catch {
      setError('Failed to load reviews.')
      setReviews([])
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => {
    void load()
  }, [load])

  const updateStatus = async (review: ProductReviewRecord, status: 'published' | 'hidden') => {
    setBusyId(review.id)
    setError('')
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(review.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'Update failed.')
        return
      }
      await logAdminActivity({
        action: status === 'published' ? 'product_review_published' : 'product_review_hidden',
        target: review.productId,
        field: 'status',
        oldValue: review.status,
        newValue: status,
        description: `${status === 'published' ? 'Published' : 'Hid'} review for ${review.productId} from ${review.displayName}`,
      })
      await load()
    } catch {
      setError('Update failed.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <AdminRoute requiredAnyPermissions={['community:moderate', 'community:read', 'products:read']}>
      <div className="min-h-screen bg-gray-50">
        <AdminPageHeader title="Product Reviews" icon={<Star className="w-5 h-5" />} />
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <p className="text-sm text-gray-600 mb-4">
            Publish a review to show it on the product detail page. Hide spam or private information.
            Do not hide a review only because the star rating is low.
          </p>
          <div className="flex flex-wrap gap-2 mb-6">
            {FILTERS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                className={`px-3 py-1.5 rounded-lg text-sm border ${
                  filter === value
                    ? 'bg-purple-600 text-white border-purple-600'
                    : 'bg-white text-gray-700 border-gray-300'
                }`}
              >
                {value === 'all' ? 'All' : value[0].toUpperCase() + value.slice(1)}
              </button>
            ))}
          </div>
          {!available ? (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 text-sm">
              Reviews table is not ready yet. Run <code>docs/product-reviews-supabase.sql</code> in
              Supabase, then refresh.
            </div>
          ) : null}
          {error ? <p className="text-sm text-red-600 mb-4">{error}</p> : null}
          {loading ? (
            <p className="text-gray-500">Loading reviews…</p>
          ) : reviews.length === 0 ? (
            <p className="text-gray-500">No reviews in this list.</p>
          ) : (
            <div className="space-y-4">
              {reviews.map((review) => (
                <article key={review.id} className="bg-white border border-gray-200 rounded-xl p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-gray-900">
                        {review.displayName} · {review.rating} star{review.rating === 1 ? '' : 's'}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        Product {review.productId} · Order {review.orderId} · {review.status}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {review.status !== 'published' ? (
                        <button
                          type="button"
                          disabled={busyId === review.id}
                          onClick={() => void updateStatus(review, 'published')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-sm disabled:opacity-50"
                        >
                          Publish
                        </button>
                      ) : null}
                      {review.status !== 'hidden' ? (
                        <button
                          type="button"
                          disabled={busyId === review.id}
                          onClick={() => void updateStatus(review, 'hidden')}
                          className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-800 text-sm disabled:opacity-50"
                        >
                          Hide
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {review.comment ? <p className="mt-3 text-sm text-gray-700">{review.comment}</p> : null}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminRoute>
  )
}
