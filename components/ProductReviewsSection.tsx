'use client'

import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'
import { formatReviewCountLabel } from '@/lib/reviewCountLabel'
import type { PublicProductReview } from '@/lib/productReviews'

type ReviewPayload = {
  available?: boolean
  average?: number
  count?: number
  reviews?: PublicProductReview[]
}

function StarRow({ rating, size = 'md' }: { rating: number; size?: 'sm' | 'md' }) {
  const cls = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'
  return (
    <div className="flex items-center" aria-hidden>
      {[...Array(5)].map((_, i) => (
        <Star
          key={i}
          className={`${cls} ${i < Math.round(rating) ? 'text-yellow-400 fill-current' : 'text-gray-300'}`}
        />
      ))}
    </div>
  )
}

export default function ProductReviewsSection({ productId }: { productId: string }) {
  const [loaded, setLoaded] = useState(false)
  const [average, setAverage] = useState(0)
  const [count, setCount] = useState(0)
  const [reviews, setReviews] = useState<PublicProductReview[]>([])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch(`/api/products/${encodeURIComponent(productId)}/reviews`, {
          cache: 'no-store',
        })
        const data = (await res.json().catch(() => ({}))) as ReviewPayload
        if (cancelled) return
        setAverage(typeof data.average === 'number' ? data.average : 0)
        setCount(typeof data.count === 'number' ? data.count : 0)
        setReviews(Array.isArray(data.reviews) ? data.reviews : [])
      } catch {
        if (!cancelled) {
          setAverage(0)
          setCount(0)
          setReviews([])
        }
      } finally {
        if (!cancelled) setLoaded(true)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [productId])

  if (!loaded) return null

  return (
    <section className="mt-8 bg-white rounded-xl shadow-sm border border-gray-200 p-6 lg:p-8">
      <h2 className="text-lg font-semibold text-gray-900 mb-3">Customer reviews</h2>
      {count > 0 ? (
        <>
          <div className="flex items-center gap-2 mb-5">
            <StarRow rating={average} />
            <span className="text-sm text-gray-600">
              {average.toFixed(1)} ({formatReviewCountLabel(count)})
            </span>
          </div>
          <ul className="space-y-4">
            {reviews.map((review) => (
              <li key={review.id} className="border-t border-gray-100 pt-4 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <StarRow rating={review.rating} size="sm" />
                  <span className="text-sm font-medium text-gray-900">{review.displayName}</span>
                </div>
                {review.comment ? (
                  <p className="text-sm text-gray-700 whitespace-pre-line">{review.comment}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-gray-500">No reviews yet.</p>
      )}
    </section>
  )
}

export function ProductReviewSummary({ productId }: { productId: string }) {
  const [average, setAverage] = useState(0)
  const [count, setCount] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch(`/api/products/${encodeURIComponent(productId)}/reviews`, {
          cache: 'no-store',
        })
        const data = (await res.json().catch(() => ({}))) as ReviewPayload
        if (cancelled) return
        setAverage(typeof data.average === 'number' ? data.average : 0)
        setCount(typeof data.count === 'number' ? data.count : 0)
      } catch {
        if (!cancelled) {
          setAverage(0)
          setCount(0)
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [productId])

  if (count <= 0) return null

  return (
    <div className="flex items-center mb-4">
      <StarRow rating={average} />
      <span className="text-sm text-gray-600 ml-2">
        {average.toFixed(1)} ({formatReviewCountLabel(count)})
      </span>
    </div>
  )
}
