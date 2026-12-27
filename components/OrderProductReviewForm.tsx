'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Star } from 'lucide-react'
import type { OrderRecord } from '@/lib/store'
import { useUserAuth } from '@/lib/userAuth'
import { customerLoginHrefWithNext } from '@/lib/storefrontLoginNext'
import {
  defaultReviewDisplayName,
  memberCanWriteOrderReview,
  orderCanLeaveReview,
  uniqueOrderProductIds,
} from '@/lib/productReviews'

type ExistingReview = {
  productId: string
  rating: number
  comment: string
  displayName: string
  status: string
}

function guestRegisterHref(email: string, orderId: string): string {
  const params = new URLSearchParams()
  const trimmed = email.trim().toLowerCase()
  if (trimmed) params.set('email', trimmed)
  params.set('next', `/orders/${encodeURIComponent(orderId)}`)
  return `/register?${params.toString()}`
}

export default function OrderProductReviewForm({ order }: { order: OrderRecord }) {
  const { isLoggedIn, user } = useUserAuth()
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    const persistApi = useUserAuth.persist
    if (!persistApi) {
      setAuthReady(true)
      return
    }
    if (persistApi.hasHydrated()) {
      setAuthReady(true)
      return
    }
    return persistApi.onFinishHydration(() => setAuthReady(true))
  }, [])
  const productIds = useMemo(() => uniqueOrderProductIds(order), [order])
  const itemName = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of order.items || []) {
      const id = String(item.productId || '').trim()
      if (id && !map.has(id)) map.set(id, item.name)
    }
    return map
  }, [order.items])

  const [available, setAvailable] = useState(true)
  const [existing, setExisting] = useState<ExistingReview[]>([])
  const [drafts, setDrafts] = useState<Record<string, { rating: number; comment: string; displayName: string }>>(
    {}
  )
  const [busyId, setBusyId] = useState('')
  const [message, setMessage] = useState('')

  const orderEmail = String(order.customer?.email || '').trim()
  const sessionEmail = String(user?.email || '').trim()
  const canReview = orderCanLeaveReview(order)
  const signedInAsBuyer = Boolean(isLoggedIn && memberCanWriteOrderReview(sessionEmail, orderEmail))
  const orderPath = `/orders/${encodeURIComponent(order.id)}`

  useEffect(() => {
    setDrafts((prev) => {
      const next = { ...prev }
      for (const id of productIds) {
        if (!next[id]) {
          next[id] = {
            rating: 0,
            comment: '',
            displayName: defaultReviewDisplayName(order.customer?.name),
          }
        }
      }
      return next
    })
  }, [order.customer?.name, productIds])

  useEffect(() => {
    if (!signedInAsBuyer || !order.id) return
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/reviews`, {
          credentials: 'include',
          cache: 'no-store',
        })
        const data = await res.json().catch(() => ({}))
        if (cancelled) return
        if (!res.ok) {
          setAvailable(false)
          return
        }
        setAvailable(data.available !== false)
        setExisting(Array.isArray(data.reviews) ? data.reviews : [])
      } catch {
        if (!cancelled) setAvailable(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [signedInAsBuyer, order.id])

  if (!canReview) {
    if (order.status === 'cancelled') return null
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Leave a review</h2>
        <p className="text-sm text-gray-600">You can leave a short review after this order is collected or delivered.</p>
      </div>
    )
  }

  if (!authReady) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Leave a review</h2>
        <p className="text-sm text-gray-600">Checking your account…</p>
      </div>
    )
  }

  if (!isLoggedIn) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Leave a review</h2>
        <p className="text-sm text-gray-600 mb-4">
          Create an account or sign in with the same email used for this order, then leave a short review.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href={guestRegisterHref(orderEmail, order.id)}
            className="inline-flex items-center px-4 py-2 rounded-lg bg-purple-600 text-white text-sm font-semibold hover:bg-purple-700"
          >
            Create an account
          </Link>
          <Link
            href={customerLoginHrefWithNext(orderPath)}
            className="inline-flex items-center px-4 py-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-800 hover:bg-gray-50"
          >
            Sign in
          </Link>
        </div>
      </div>
    )
  }

  if (!signedInAsBuyer) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Leave a review</h2>
        <p className="text-sm text-gray-600">
          Sign in with the email used for this order to leave a review.
        </p>
      </div>
    )
  }

  const submit = async (productId: string) => {
    const draft = drafts[productId]
    if (!draft?.rating) {
      setMessage('Please choose a star rating.')
      return
    }
    setBusyId(productId)
    setMessage('')
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/reviews`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          rating: draft.rating,
          comment: draft.comment,
          displayName: draft.displayName,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage(typeof data.error === 'string' ? data.error : 'Could not save your review.')
        return
      }
      setExisting((prev) => [
        ...prev.filter((row) => row.productId !== productId),
        {
          productId,
          rating: draft.rating,
          comment: draft.comment,
          displayName: draft.displayName,
          status: 'pending',
        },
      ])
      setMessage('Thank you. Your review will appear on the product page after a short check.')
    } catch {
      setMessage('Could not save your review.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-6">
      <h2 className="text-lg font-semibold text-gray-900 mb-2">Leave a review</h2>
      <p className="text-sm text-gray-600 mb-4">
        A star rating is enough. A short comment and first name are optional.
      </p>
      {!available ? (
        <p className="text-sm text-gray-500">Reviews are temporarily unavailable.</p>
      ) : (
        <div className="space-y-5">
          {productIds.map((productId) => {
            const already = existing.find((row) => row.productId === productId)
            const draft = drafts[productId] || {
              rating: 0,
              comment: '',
              displayName: defaultReviewDisplayName(order.customer?.name),
            }
            return (
              <div key={productId} className="border border-gray-100 rounded-xl p-4">
                <p className="font-medium text-gray-900 mb-3">{itemName.get(productId) || 'Product'}</p>
                {already ? (
                  <p className="text-sm text-gray-600">
                    {already.status === 'published'
                      ? 'Your review is published on the product page.'
                      : already.status === 'hidden'
                        ? 'Your review is not shown on the product page.'
                        : 'Thank you. Your review is waiting for a short check.'}
                  </p>
                ) : (
                  <>
                    <div className="flex items-center gap-1 mb-3" role="radiogroup" aria-label="Star rating">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() =>
                            setDrafts((prev) => ({
                              ...prev,
                              [productId]: { ...draft, rating: value },
                            }))
                          }
                          className="p-1"
                          aria-label={`${value} star${value === 1 ? '' : 's'}`}
                        >
                          <Star
                            className={`w-6 h-6 ${
                              value <= draft.rating ? 'text-yellow-400 fill-current' : 'text-gray-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <label className="block text-sm text-gray-700 mb-1">Display name</label>
                    <input
                      type="text"
                      maxLength={40}
                      value={draft.displayName}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [productId]: { ...draft, displayName: e.target.value },
                        }))
                      }
                      className="w-full mb-3 px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    />
                    <label className="block text-sm text-gray-700 mb-1">Short comment (optional)</label>
                    <textarea
                      maxLength={200}
                      rows={2}
                      value={draft.comment}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [productId]: { ...draft, comment: e.target.value },
                        }))
                      }
                      className="w-full mb-3 px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    />
                    <button
                      type="button"
                      disabled={busyId === productId}
                      onClick={() => void submit(productId)}
                      className="px-4 py-2 rounded-lg bg-purple-600 text-white text-sm font-semibold hover:bg-purple-700 disabled:opacity-50"
                    >
                      {busyId === productId ? 'Sending…' : 'Submit review'}
                    </button>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
      {message ? <p className="mt-3 text-sm text-gray-700">{message}</p> : null}
    </div>
  )
}
