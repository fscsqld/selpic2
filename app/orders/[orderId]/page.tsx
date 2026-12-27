'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import Header from '@/components/Header'
import OrderTracking from '@/components/OrderTracking'
import OrderEmailConfirmation from '@/components/OrderEmailConfirmation'
import { useStore } from '@/lib/store'
import { useContentStore } from '@/lib/contentStore'
import {
  formatPromoDiscountCaption,
  formatPromoCodeDiscountCaption,
  productNameMapFromOrderItems,
  resolvePromoOfferFromCodes,
} from '@/lib/checkout/promoCheckoutDiscount'
import { useUserAuth } from '@/lib/userAuth'
import { formatAuPhoneHyphen } from '@/lib/phone'
import { useTranslation } from '@/lib/useTranslation'
import { useCustomerOrdersLedgerSync } from '@/lib/useCustomerOrdersLedgerSync'
import { getColorName } from '@/lib/colorUtils'
import { getOrderItemLineMoney } from '@/lib/orderItemLineTotals'
import { getCustomizationSurchargeLabel } from '@/lib/orderCustomizationSurcharge'
import { resolveOrderItemBuyAgain } from '@/lib/orderItemBuyAgain'
import CustomizationDisplayLines from '@/components/CustomizationDisplayLines'
import OrderProductReviewForm from '@/components/OrderProductReviewForm'
import {
  getOrderItemCustomizationDisplayLines,
  shouldSuppressOrderMerchColorChip,
  shouldSuppressOrderMerchSizeChip,
} from '@/lib/mixedLabelsCartDisplay'
import { productColorFieldLabel } from '@/lib/stickerPrintColorLabel'
import {
  formatGstIncludedOnMerchandise,
  merchandiseDiscountFromOrder,
} from '@/lib/checkout/gstInclusive'
import { customerMayViewLocalOrder } from '@/lib/orders/customerOrderPayload'

export default function OrderDetailPage() {
  const params = useParams<{ orderId: string }>()
  const router = useRouter()
  const { t } = useTranslation()
  const { orders, products, _hasHydrated } = useStore()
  const promoCodes = useContentStore((s) => s.promoCodes)
  const { isLoggedIn, user } = useUserAuth()
  const { ledgerSyncDone } = useCustomerOrdersLedgerSync()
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

  const orderId = Array.isArray(params?.orderId) ? params.orderId[0] : params?.orderId
  const storedOrder = orders.find(o => o.id === orderId)
  const order =
    storedOrder &&
    customerMayViewLocalOrder({
      isLoggedIn,
      sessionEmail: user?.email,
      orderEmail: storedOrder.customer?.email,
    })
      ? storedOrder
      : undefined

  const productById = useMemo(() => {
    const m = new Map<string, (typeof products)[number]>()
    for (const p of products) {
      m.set(String(p.id), p)
    }
    return m
  }, [products])

  const getBundleCategoryLabel = (category?: string) => {
    switch (category) {
      case 'Stickers':
        return '🏷️ Sticker'
      case 'Stamps':
        return '📮 Stamp'
      case 'PhoneCases':
        return '📱 Phone Case'
      case 'HotGoods':
        return '🔥 Market S'
      default:
        return category || 'Item'
    }
  }

  // Wait for hydration before showing not found
  if (!_hasHydrated || !authReady) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-gray-500">
            Loading order...
          </div>
        </div>
      </div>
    )
  }

  const awaitingLedgerMerge =
    Boolean(isLoggedIn && user?.email?.trim()) && !ledgerSyncDone

  if (awaitingLedgerMerge) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-gray-500">
            Loading order...
          </div>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center">
            <h1 className="text-2xl font-semibold text-gray-900 mb-2">{t('ordersPage.notFound')}</h1>
            <p className="text-sm text-gray-600">
              {isLoggedIn
                ? 'This order is not in your order history. Check that you signed in with the email used at checkout.'
                : 'Sign in or create an account with the same email used for this order to see it in Order history.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              {!isLoggedIn ? (
                <button
                  onClick={() =>
                    router.push(
                      orderId
                        ? `/login?next=${encodeURIComponent(`/orders/${orderId}`)}`
                        : '/login?next=%2Forders'
                    )
                  }
                  className="inline-flex items-center px-4 py-2 rounded-lg bg-purple-600 text-white hover:bg-purple-700"
                >
                  Sign in
                </button>
              ) : (
                <button
                  onClick={() => router.push('/orders')}
                  className="inline-flex items-center px-4 py-2 rounded-lg bg-purple-600 text-white hover:bg-purple-700"
                >
                  Order history
                </button>
              )}
              <button
                onClick={() =>
                  router.push(
                    orderId ? `/orders?orderId=${encodeURIComponent(orderId)}` : '/orders'
                  )
                }
                className="inline-flex items-center px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-800 hover:bg-gray-50"
              >
                Look up this order
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-light text-slate-900 tracking-wide">Order {order.id}</h1>
            <p className="text-gray-500 mt-1">{t('ordersPage.placedOn')}: {new Date(order.createdAtIso).toLocaleString()}</p>
          </div>
          <button onClick={() => router.push('/orders')} className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800">
            {t('ordersPage.backToOrders')}
          </button>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <div className="md:col-span-2 space-y-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('ordersPage.items')}</h2>
              <div className="divide-y divide-gray-100">
                {order.items.map((item) => {
                  const liveProduct = productById.get(String(item.productId)) ?? null
                  const buyAgain = resolveOrderItemBuyAgain(liveProduct)
                  return (
                  <div key={item.productId + item.name} className="py-4">
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-gray-900">{item.name}</p>
                          <p className="text-sm text-gray-500">Qty: {item.quantity}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                                buyAgain.status === 'in_stock'
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : buyAgain.status === 'out_of_stock'
                                    ? 'bg-amber-50 text-amber-900'
                                    : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              {buyAgain.statusLabel}
                            </span>
                            {buyAgain.href && buyAgain.ctaLabel ? (
                              <Link
                                href={buyAgain.href}
                                className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold shadow-sm transition-colors ${
                                  buyAgain.status === 'in_stock'
                                    ? 'bg-purple-600 text-white hover:bg-purple-700'
                                    : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
                                }`}
                              >
                                {buyAgain.ctaLabel}
                              </Link>
                            ) : (
                              <span className="text-xs text-gray-500">
                                This product is no longer in the shop.
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {(() => {
                            const { baseUnit, surchargeUnit, lineTotal } = getOrderItemLineMoney(item)
                            const qty = item.quantity
                            const baseTotal = baseUnit * qty
                            const optionsTotal = surchargeUnit * qty
                            const label =
                              optionsTotal > 0.001
                                ? getCustomizationSurchargeLabel(item.customizations, { size: item.size })
                                : ''

                            return (
                              <div>
                                <p className="font-semibold">${baseTotal.toFixed(2)}</p>
                                {optionsTotal > 0.001 && (
                                  <p className="text-xs text-gray-500 mt-1">
                                    + {label} +${optionsTotal.toFixed(2)}
                                  </p>
                                )}
                              </div>
                            )
                          })()}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 mt-2 text-xs text-gray-600">
                        {item.subcategory && (
                          <span className="px-2 py-1 rounded-full bg-red-100 text-red-700">
                            {item.subcategory}
                          </span>
                        )}
                        {item.brand && (
                          <span className="px-2 py-1 rounded-full bg-indigo-100 text-indigo-700">
                            {item.brand}
                          </span>
                        )}
                        {item.size && !shouldSuppressOrderMerchSizeChip(item.customizations) && (
                          <span className="px-2 py-1 rounded-full bg-gray-100 text-gray-700">
                            Size: {item.size}
                          </span>
                        )}
                        {item.color && !shouldSuppressOrderMerchColorChip(item.customizations) && (
                          <span className="px-2 py-1 rounded-full bg-pink-100 text-pink-700">
                            {productColorFieldLabel(item.category)}: {item.color}
                          </span>
                        )}
                      </div>
                      {item.bundleItems && item.bundleItems.length > 0 && (
                        <div className="mt-2 text-xs text-gray-600">
                          <p className="font-semibold text-gray-700">Included Items:</p>
                          <div className="space-y-1 mt-1">
                            {item.bundleItems.map((bundleItem, idx) => (
                              <div
                                key={`${bundleItem.productId || bundleItem.name}-${idx}`}
                                className="flex items-center gap-2 pl-2"
                              >
                                <span className="font-medium">
                                  {getBundleCategoryLabel(bundleItem.category)} {bundleItem.name}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {item.customizations &&
                        Object.entries(item.customizations).filter(([key]) => !key.includes('customizedImage')).length > 0 && (
                        <div className="mt-2 text-xs text-gray-500">
                          {(item.customizations as any)?.bundleType === 'bundle' ? (
                            // 묶음 상품 커스터마이징 정보 표시
                            <div className="space-y-1">
                              <p className="font-semibold text-gray-700 mb-1">Bundle Customization:</p>
                              {Object.entries(item.customizations)
                                .filter(([key]) => key !== 'bundleType' && !key.includes('customizedImage'))
                                .map(([key, value]) => {
                                  const parts = key.split('_')
                                  if (parts.length >= 3) {
                                    const category = parts[0]
                                    const index = parts[1]
                                    const option = parts.slice(2).join('_')
                                    
                                    const categoryLabel = category === 'sticker' ? '🏷️ Sticker' : 
                                                         category === 'stamp' ? '📮 Stamp' : 
                                                         category === 'phoneCase' ? '📱 Phone Case' : category
                                    
                                    const isColor = option === 'color' && String(value).startsWith('#')
                                    
                                    return (
                                      <div key={key} className="flex items-center gap-2 pl-2">
                                        <span className="font-medium">{categoryLabel} {parseInt(index) + 1} - {option}:</span>
                                        {isColor ? (
                                          <div className="flex items-center gap-2">
                                            <div 
                                              className="w-4 h-4 rounded border border-gray-300"
                                              style={{ backgroundColor: String(value) }}
                                              title={String(value)}
                                            />
                                            <span className="font-medium">{getColorName(String(value))}</span>
                                          </div>
                                        ) : (
                                          <span>{String(value)}</span>
                                        )}
                                      </div>
                                    )
                                  }
                                  return null
                                })}
                            </div>
                          ) : (item.customizations as any)?.setType === 'set' ? (
                            // SET 상품 커스터마이징 정보 표시 (일반 스티커 형식으로)
                            (() => {
                              // SET 아이템들을 그룹화
                              const setItems: Record<number, { designName?: string; text?: string; font?: string; color?: string }> = {}
                              
                              Object.entries(item.customizations).forEach(([key, value]) => {
                                if (key.startsWith('item') && (key.includes('_designName') || key.includes('_text') || key.includes('_font') || key.includes('_color'))) {
                                  const match = key.match(/item(\d+)_(designName|text|font|color)/)
                                  if (match) {
                                    const itemIndex = parseInt(match[1])
                                    const optionType = match[2] as 'designName' | 'text' | 'font' | 'color'
                                    if (!setItems[itemIndex]) {
                                      setItems[itemIndex] = {}
                                    }
                                    setItems[itemIndex][optionType] = String(value)
                                  }
                                }
                              })
                              
                              return (
                                <div className="space-y-2">
                                  {Object.entries(setItems)
                                    .sort(([a], [b]) => parseInt(a) - parseInt(b))
                                    .map(([index, options]) => (
                                      <div key={index} className="space-y-1 pl-2 border-l-2 border-blue-200">
                                        <p className="font-semibold text-gray-700 mb-1">Item {index}</p>
                                        {options.designName && (
                                          <div className="flex items-center gap-2">
                                            <span className="font-medium">Design:</span>
                                            <span>{options.designName}</span>
                                          </div>
                                        )}
                                        {options.text && (
                                          <div className="flex items-center gap-2">
                                            <span className="font-medium">Text:</span>
                                            <span>{options.text}</span>
                                          </div>
                                        )}
                                        {options.font && (
                                          <div className="flex items-center gap-2">
                                            <span className="font-medium">Font:</span>
                                            <span>{options.font}</span>
                                          </div>
                                        )}
                                        {options.color && (
                                          <div className="flex items-center gap-2">
                                            <span className="font-medium">Color:</span>
                                            {options.color.startsWith('#') ? (
                                              <div className="flex items-center gap-2">
                                                <div 
                                                  className="w-4 h-4 rounded border border-gray-300"
                                                  style={{ backgroundColor: options.color }}
                                                  title={options.color}
                                                />
                                                <span className="font-medium">{getColorName(options.color)}</span>
                                              </div>
                                            ) : (
                                              <span>{options.color}</span>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                </div>
                              )
                            })()
                          ) : (
                            <CustomizationDisplayLines
                              lines={getOrderItemCustomizationDisplayLines(item.customizations, 'customer')}
                              className="text-xs text-gray-500"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  )
                })}
              </div>
            </div>

            <OrderProductReviewForm order={order} />

            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('ordersPage.shipping')}</h2>
              <div className="text-sm text-gray-700">
                <div className="font-medium mb-1">{order.customer.name}</div>
                <div>{order.address.asSingleLine}</div>
                <div className="text-gray-500 mt-1">{order.customer.email} · {formatAuPhoneHyphen(order.customer.phone)}</div>
              </div>
            </div>

            {/* Order Tracking */}
            <OrderTracking order={order} />

            {/* Order Email Confirmation */}
            <OrderEmailConfirmation order={order} />
          </div>

          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Summary</h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><span>${order.subtotal.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>{t('checkout.gstInclude')}</span><span>{formatGstIncludedOnMerchandise(order.subtotal, merchandiseDiscountFromOrder(order))}</span></div>
                <div className="flex justify-between"><span>Shipping</span><span>${order.shippingPrice.toFixed(2)}</span></div>
                {order.paymentFee && order.paymentFee > 0 && (
                  <div className="flex justify-between"><span>Payment Fee</span><span>${order.paymentFee.toFixed(2)}</span></div>
                )}
                {order.discount && order.discount > 0 && (
                  <div className="flex justify-between text-green-600 font-medium">
                    <span>
                      {formatPromoDiscountCaption(
                        order.promoCode || '',
                        resolvePromoOfferFromCodes(
                          order.promoCode,
                          promoCodes,
                          productNameMapFromOrderItems(order.items)
                        )
                      )}
                    </span>
                    <span>-${order.discount.toFixed(2)}</span>
                  </div>
                )}
                {order.discount && order.discount > 0 && (
                  <div className="pt-2 border-t border-gray-200">
                    <div className="flex justify-between text-xs text-gray-500 mb-1">
                      <span>Subtotal + Shipping{order.paymentFee && order.paymentFee > 0 ? ' + Payment Fee' : ''}</span>
                      <span>${(order.subtotal + order.shippingPrice + (order.paymentFee || 0)).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-green-600 font-medium">
                      <span>
                        {formatPromoCodeDiscountCaption(
                          order.promoCode || '',
                          resolvePromoOfferFromCodes(
                            order.promoCode,
                            promoCodes,
                            productNameMapFromOrderItems(order.items)
                          )
                        )}
                      </span>
                      <span>-${order.discount.toFixed(2)}</span>
                    </div>
                  </div>
                )}
                <div className="border-t pt-3 mt-3 flex justify-between text-base font-semibold"><span>{t('ordersPage.total')}</span><span>${order.total.toFixed(2)}</span></div>
                <div className="mt-2 text-gray-500">Payment: {order.paymentMethodName || order.paymentMethod.toUpperCase()}</div>
                {order.promoCode && (
                  <div className="text-gray-500">Promo Code: <span className="font-mono font-semibold text-green-600">{order.promoCode}</span></div>
                )}
                <div className="text-gray-500">Status: {order.status}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}


