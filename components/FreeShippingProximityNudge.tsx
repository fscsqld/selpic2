'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { useContentStore, type ShippingOption } from '@/lib/contentStore'
import { useStore } from '@/lib/store'
import { useUserAuth } from '@/lib/userAuth'
import {
  getFreeShippingAddOnOffers,
  getFreeShippingGapState,
  type FreeShippingAddOnOffer,
  type FreeShippingCartLine,
  type FreeShippingCatalogProduct,
} from '@/lib/shipping/freeShippingProximity'
import {
  cartLineHasCompletedCustomization,
  getFreeShippingOfferAction,
} from '@/lib/freeShippingOfferAction'
import { stripLeakedMixedLabelsCatalogFields } from '@/lib/mixedLabelsProduct'

type FreeShippingProximityNudgeProps = {
  cart: FreeShippingCartLine[]
  catalog: FreeShippingCatalogProduct[]
  merchandiseSubtotal: number
  vipFreeShipping: boolean
  currentChargedShipping: number
  shippingOptions: ShippingOption[]
  configuredDefaultId?: string | null
  keepSelectedOptionId?: string | null
  compact?: boolean
}

function offerShippingNote(offer: FreeShippingAddOnOffer): string {
  if (offer.newChargedShipping <= 0) {
    return offer.customerSaves > 0
      ? `Regular delivery becomes free. You save $${offer.customerSaves.toFixed(2)} vs this cart.`
      : 'Regular delivery becomes free on this cart.'
  }
  return `Free shipping covers regular tracked delivery. Selected upgrade shipping stays $${offer.newChargedShipping.toFixed(2)}.`
}

export default function FreeShippingProximityNudge({
  cart,
  catalog,
  merchandiseSubtotal,
  vipFreeShipping,
  currentChargedShipping,
  shippingOptions,
  configuredDefaultId,
  keepSelectedOptionId,
  compact = false,
}: FreeShippingProximityNudgeProps) {
  const freeShippingSettings = useContentStore((s) => s.freeShippingSettings)
  const { addToCart } = useStore()
  const { isLoggedIn } = useUserAuth()

  const gap = useMemo(
    () =>
      getFreeShippingGapState({
        merchandiseSubtotal,
        freeShippingEnabled: Boolean(freeShippingSettings.enabled),
        freeShippingThreshold: Number(freeShippingSettings.threshold),
        vipFreeShipping,
        currentChargedShipping,
      }),
    [
      merchandiseSubtotal,
      freeShippingSettings.enabled,
      freeShippingSettings.threshold,
      vipFreeShipping,
      currentChargedShipping,
    ]
  )

  const liveCatalog = useMemo(
    () => catalog.map((product) => stripLeakedMixedLabelsCatalogFields(product)),
    [catalog]
  )

  const offers = useMemo(
    () =>
      gap.showOffers
        ? getFreeShippingAddOnOffers({
            cart,
            catalog: liveCatalog,
            merchandiseSubtotal,
            freeShipping: freeShippingSettings,
            vipFreeShipping,
            shippingOptions,
            configuredDefaultId,
            currentChargedShipping,
            keepSelectedOptionId,
          })
        : [],
    [
      gap.showOffers,
      cart,
      liveCatalog,
      merchandiseSubtotal,
      freeShippingSettings,
      vipFreeShipping,
      shippingOptions,
      configuredDefaultId,
      currentChargedShipping,
      keepSelectedOptionId,
    ]
  )

  const reachedThreshold =
    Boolean(freeShippingSettings.enabled) &&
    !vipFreeShipping &&
    gap.remaining <= 0 &&
    merchandiseSubtotal >= Number(freeShippingSettings.threshold) &&
    Number(freeShippingSettings.threshold) > 0

  if (reachedThreshold && currentChargedShipping <= 0) {
    return (
      <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
        <p className="font-semibold">You have reached free shipping.</p>
        <p className="mt-1 text-xs text-emerald-800">
          Regular delivery is free on orders over ${Number(freeShippingSettings.threshold).toFixed(0)}.
          Express Post stays an upgrade if you choose it at checkout.
        </p>
      </div>
    )
  }

  if (!gap.showProgress) return null

  const addOffer = (offer: FreeShippingAddOnOffer) => {
    const completed = cart.find(
      (line) =>
        String(line.product?.id || '') === String(offer.product.id) &&
        cartLineHasCompletedCustomization(line.customizations)
    )
    const added = addToCart(
      {
        product: offer.product as never,
        quantity: offer.quantityToAdd,
        customizations: completed?.customizations || offer.customizations,
      },
      isLoggedIn
    )
    if (!added) {
      alert('Unable to add this item. Check stock and try again.')
    }
  }

  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
      <p className="text-sm font-semibold text-blue-950">
        Add ${gap.remaining.toFixed(2)} more for free shipping
      </p>
      <p className="mt-1 text-xs text-blue-800">
        {freeShippingSettings.message || `Free shipping on orders over $${gap.threshold.toFixed(0)}`}.
        Progress uses the merchandise subtotal before discounts.
      </p>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-blue-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(gap.progress * 100)}
        aria-label="Progress toward free shipping"
      >
        <div
          className="h-full rounded-full bg-blue-600"
          style={{ width: `${Math.round(gap.progress * 100)}%` }}
        />
      </div>
      <p className="mt-1 text-xs font-semibold text-blue-700">
        Select Click &amp; Collect (Mansfield) at checkout.
      </p>

      {gap.showOffers && offers.length > 0 && (
        <div className="mt-3 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-900">
            Add these to unlock free shipping
          </p>
          <ul className="space-y-2">
            {offers.map((offer) => {
              const pdpHref = `/products/${encodeURIComponent(offer.product.id)}`
              const action = getFreeShippingOfferAction({
                product: offer.product,
                quantityToAdd: offer.quantityToAdd,
                cart,
              })
              const titleHref = action.kind === 'customize' ? action.href : pdpHref
              const simpleSku = action.kind === 'customize'
              return (
                <li
                  key={`${offer.product.id}:${offer.quantityToAdd}`}
                  className="flex gap-3 rounded-lg border border-blue-100 bg-white/90 p-2.5"
                >
                  {!compact && offer.product.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={offer.product.image}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded-md object-cover bg-white"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <Link href={titleHref} className="text-sm font-semibold text-slate-900 hover:underline">
                      {!simpleSku && offer.quantityToAdd > 1
                        ? `${offer.quantityToAdd} × ${offer.product.name}`
                        : offer.product.name}
                    </Link>
                    <p className="text-xs text-slate-700">
                      {simpleSku
                        ? `From $${offer.unitPrice.toFixed(2)}`
                        : `Add $${offer.addCost.toFixed(2)}`}
                      {offer.inCart ? ' of an item already in your cart' : ''}
                    </p>
                    {simpleSku ? (
                      <p className="mt-0.5 text-xs text-slate-600">
                        Choose pack size and quantity on the next page, then customise the name.
                      </p>
                    ) : null}
                    <p className="mt-0.5 text-xs text-emerald-800">{offerShippingNote(offer)}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {action.kind === 'customize' ? (
                        <Link
                          href={action.href}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          {action.label}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addOffer(offer)}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          {action.label}
                        </button>
                      )}
                      <Link
                        href={pdpHref}
                        className="rounded-lg border border-blue-300 px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-white"
                      >
                        View
                      </Link>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
