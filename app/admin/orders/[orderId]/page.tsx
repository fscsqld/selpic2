'use client'

import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import AdminRoute from '@/components/AdminRoute'
import OrderTracking from '@/components/OrderTracking'
import OrderEmailConfirmation from '@/components/OrderEmailConfirmation'
import { useStore, ORDER_PLATFORM_LABEL } from '@/lib/store'
import { useAdminAuth } from '@/lib/adminAuth'
import { adminHasPermission } from '@/lib/adminPermissionCheck'
import { useTranslation } from '@/lib/useTranslation'
import { getColorName } from '@/lib/colorUtils'
import { getOrderItemLineMoney } from '@/lib/orderItemLineTotals'
import { getCustomizationSurchargeLabel } from '@/lib/orderCustomizationSurcharge'
import CustomizationDisplayLines from '@/components/CustomizationDisplayLines'
import { getOrderItemCustomizationDisplayLines } from '@/lib/mixedLabelsCartDisplay'
import { ArrowLeft, Package, Truck, User, MapPin, CreditCard, Calendar, DollarSign, MessageSquare, Printer, Copy, X, Check } from 'lucide-react'
import Link from 'next/link'
// Accounting is an independent app — HTTP bridge only (never import sandbox modules).
import { recordOrderToAccountingAsyncWithRetry } from '@/lib/admin/recordOrderToAccountingBridge'
import { openInternalShippingLabelPdf } from '@/lib/admin/shippingLabelClient'
import type { AdminShippingLabelSlot } from '@/lib/shipping/buildAdminShippingLabelPdf'
import type { ShippingLabelOrientation } from '@/lib/shipping/shippingLabelOrientation'
import type { ShippingLabelFromOverride } from '@/lib/shipping/shippingLabelFrom'
import ShippingLabelFromOverrideFields, {
  EMPTY_SHIPPING_LABEL_FROM_FORM,
} from '@/components/admin/ShippingLabelFromOverrideFields'
import { orderRequiresTrackingNumber, resolveOrderShippingSnapshot, isOrderClickAndCollect } from '@/lib/shipping/shippingSnapshot'
import { getShippingFulfillmentBadge } from '@/lib/shipping/shippingFulfillmentBadge'
import { getShippingCarrierRecommendation } from '@/lib/shipping/shippingCarrierRecommend'
import {
  formatOrderItemPreorderNote,
  MARKET_S_PREORDER_BADGE,
  orderIncludesPreorder,
} from '@/lib/marketSPreorder'
import {
  formatPreorderDispatchSummaryLines,
  getEarliestPreorderShipsFrom,
} from '@/lib/orderPreorderFulfillment'
import { buildPickupReadySms } from '@/lib/pickupReadySms'
import { logAdminActivity } from '@/lib/logAdminActivity'
import {
  fulfillmentCompleteRetryNeeded,
  orderCanMarkDelivered,
} from '@/lib/orders/fulfillmentCompleteEligibility'

const LABEL_SLOT_OPTIONS: Array<{ value: AdminShippingLabelSlot; label: string }> = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' },
]

const ORIENTATION_OPTIONS: Array<{ value: ShippingLabelOrientation; label: string }> = [
  { value: 'portrait', label: 'Portrait (default)' },
  { value: 'landscape', label: 'Landscape' },
]

export default function AdminOrderDetailPage() {
  const params = useParams<{ orderId: string }>()
  const router = useRouter()
  const { t } = useTranslation()
  const { adminUser } = useAdminAuth()
  const canWriteOrders = adminHasPermission(adminUser, 'orders:write')

  const denyOrderWrite = () => {
    alert('You do not have permission to modify orders.')
  }

  const {
    orders,
    addTrackingNumber,
    updateDeliveryStatus,
    sendOrderConfirmationEmail: sendOrderConfirmationEmailFromStore,
    resendOrderConfirmationEmail: resendOrderConfirmationEmailFromStore,
    sendReceiptEmail: sendReceiptEmailFromStore,
    refreshOrdersFromStorage,
    mergeOrdersFromServer,
  } = useStore()
  const performedBy = adminUser?.username || 'admin'
  const [isLoading, setIsLoading] = useState(false)
  const [showCustomerMessage, setShowCustomerMessage] = useState(false)
  const [isSendingReceipt, setIsSendingReceipt] = useState(false)
  const [delayShipsFrom, setDelayShipsFrom] = useState('')
  const [delayNote, setDelayNote] = useState('')
  const [isSendingDelayEmail, setIsSendingDelayEmail] = useState(false)
  const [ausPostLabelBusy, setAusPostLabelBusy] = useState(false)
  const [labelSlot, setLabelSlot] = useState<AdminShippingLabelSlot>('top-left')
  const [labelOrientation, setLabelOrientation] = useState<ShippingLabelOrientation>('portrait')
  const [useCustomFrom, setUseCustomFrom] = useState(false)
  const [fromOverride, setFromOverride] = useState<ShippingLabelFromOverride>(EMPTY_SHIPPING_LABEL_FROM_FORM)
  const [ledgerReady, setLedgerReady] = useState(false)
  const [statusSaving, setStatusSaving] = useState(false)

  const orderId = Array.isArray(params?.orderId) ? params.orderId[0] : params?.orderId
  const order = orders.find(o => o.id === orderId)
  const orderIsPreorder = order ? orderIncludesPreorder(order) : false

  useEffect(() => {
    if (!order || !orderIsPreorder) return
    const earliest = getEarliestPreorderShipsFrom(order.items)
    if (earliest) setDelayShipsFrom((prev) => prev || earliest)
  }, [order?.id, orderIsPreorder])
  const persistOrderPayloadToLedger = useCallback(
    async (targetOrderId: string) => {
      const latest = useStore.getState().orders.find((o) => o.id === targetOrderId)
      if (!latest) return
      const res = await fetch(`/api/orders/${encodeURIComponent(targetOrderId)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: latest }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Failed to save order.')
      }
      if (data.order) {
        mergeOrdersFromServer([data.order])
      }
    },
    [mergeOrdersFromServer]
  )

  useEffect(() => {
    if (!orderId) return
    let cancelled = false
    ;(async () => {
      refreshOrdersFromStorage()
      try {
        const res = await fetch('/api/orders', { cache: 'no-store', credentials: 'same-origin' })
        if (res.ok) {
          const data = await res.json()
          if (Array.isArray(data.orders) && data.orders.length > 0) {
            mergeOrdersFromServer(data.orders)
          }
        }
        const hasLocal = useStore.getState().orders.some((o) => o.id === orderId)
        if (!hasLocal) {
          const r2 = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
            cache: 'no-store',
            credentials: 'same-origin',
          })
          if (r2.ok) {
            const d = await r2.json()
            if (d.order) mergeOrdersFromServer([d.order])
          }
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setLedgerReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [orderId, mergeOrdersFromServer, refreshOrdersFromStorage])

  useEffect(() => {
    if (!ledgerReady) return
    if (!order) {
      router.push('/admin/orders')
    }
  }, [order, router, ledgerReady])

  useEffect(() => {
    if (!order) return
    const saved = order.shippingLabelFromOverride
    if (saved && saved.streetAddress && saved.suburb && saved.state && saved.postcode) {
      setUseCustomFrom(true)
      setFromOverride({
        name: saved.name || 'SELPIC',
        streetAddress: saved.streetAddress,
        streetAddress2: saved.streetAddress2 || '',
        suburb: saved.suburb,
        state: saved.state,
        postcode: saved.postcode,
        country: saved.country || 'Australia',
      })
    } else {
      setUseCustomFrom(false)
      setFromOverride(EMPTY_SHIPPING_LABEL_FROM_FORM)
    }
    setLabelOrientation(order.shippingLabelOrientation === 'landscape' ? 'landscape' : 'portrait')
    // Hydrate when order id or persisted FROM / orientation snapshot changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional snapshot key
  }, [
    order?.id,
    order?.shippingLabelOrientation ?? '',
    order?.shippingLabelFromOverride
      ? `${order.shippingLabelFromOverride.name}|${order.shippingLabelFromOverride.streetAddress}|${order.shippingLabelFromOverride.suburb}|${order.shippingLabelFromOverride.state}|${order.shippingLabelFromOverride.postcode}|${order.shippingLabelFromOverride.country || ''}`
      : '',
  ])

  const handleAddTrackingNumber = async (trackingNumber: string, provider: string) => {
    if (!canWriteOrders) {
      denyOrderWrite()
      return
    }
    if (order) {
      setIsLoading(true)
      try {
        addTrackingNumber(order.id, trackingNumber, provider)
        await persistOrderPayloadToLedger(order.id)
        // Do not email here — dispatch email is sent once when status becomes shipped.
        alert('Tracking number added successfully!')
      } catch (error) {
        console.error('Error adding tracking number:', error)
        alert('Failed to add tracking number')
      } finally {
        setIsLoading(false)
      }
    }
  }

  const handleUpdateDeliveryStatus = async (status: string, location: string, description: string) => {
    if (!canWriteOrders) {
      denyOrderWrite()
      return
    }
    if (order) {
      setIsLoading(true)
      try {
        updateDeliveryStatus(order.id, status as any, location, description)
        await persistOrderPayloadToLedger(order.id)
        // Show success message
        alert('Delivery status updated successfully!')
      } catch (error) {
        console.error('Error updating delivery status:', error)
        alert('Failed to update delivery status')
      } finally {
        setIsLoading(false)
      }
    }
  }

  // ✅ 주문 승인 핸들러 (Supabase 반영 + 회계 장부 자동 기록 포함)
  const handleApproveOrder = async () => {
    if (!canWriteOrders) {
      denyOrderWrite()
      return
    }
    if (!order) return

    try {
      await patchLedgerStatus('approved')

      // 2. 회계 장부 자동 기록 (비동기, await 하지 않음, 재시도 로직 포함)
      recordOrderToAccountingAsyncWithRetry(
        {
          id: order.id,
          orderId: order.id,
          transactionDate: order.createdAtIso || new Date().toISOString(),
          amount: order.total - (order.gst || order.total / 11), // GST 제외한 금액
          gst: order.gst || order.total / 11, // GST 금액
          status: 'approved',
          paymentMethod: order.paymentMethod || 'card',
          metadata: {
            customerName: order.customer?.name || 'Unknown',
            customerEmail: order.customer?.email || '',
            items: order.items?.map(item => ({
              name: item.name,
              quantity: item.quantity,
              price: item.price,
            })) || [],
          },
          createdAt: order.createdAtIso || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        adminUser?.username,
        adminUser?.role
      )
      
      // 3. 성공 메시지
      alert('Order approved successfully!')
    } catch (error) {
      console.error('Error approving order:', error)
      alert('Failed to approve order')
    }
  }

  const sendOrderConfirmationEmail = async (orderId: string) => {
    return sendOrderConfirmationEmailFromStore(orderId)
  }

  const resendOrderConfirmationEmail = async (orderId: string) => {
    return resendOrderConfirmationEmailFromStore(orderId)
  }

  const formatShippingOption = (optionId: string) => {
    if (!optionId) return '-'
    if (optionId === 'mansfield-same-day') return 'mansfield-free delivery'
    const labels: Record<string, string> = {
      'standard-letter': 'Standard Letter',
      'tracked-letter': 'Tracked Letter',
      'express-post': 'Express Post',
      'parcel-post': 'Parcel Post (Goods)',
      'local-pickup': 'Click & Collect (Mansfield)',
      'auspost-letter': 'Standard Letter (legacy)',
      'auspost-regular': 'Parcel Post (legacy)',
      'auspost-tracked': 'Parcel + Signature (legacy)',
      'auspost-express': 'Express Post (legacy)',
      'cash-on-delivery': 'Cash on Delivery (legacy)',
    }
    return labels[optionId] || optionId
  }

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

  if (!order && !ledgerReady) {
    return (
      <AdminRoute requiredPermissions={['orders:read']}>
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-center text-gray-600">
            <div className="w-10 h-10 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p>Loading order…</p>
          </div>
        </div>
      </AdminRoute>
    )
  }

  if (!order && ledgerReady) {
    return (
      <AdminRoute requiredPermissions={['orders:read']}>
        <div className="min-h-screen bg-gray-50">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center">
              <h1 className="text-2xl font-semibold text-gray-900 mb-2">Order not found</h1>
              <button 
                onClick={() => router.push('/admin/orders')} 
                className="mt-4 inline-flex items-center px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Back to Orders
              </button>
            </div>
          </div>
        </div>
      </AdminRoute>
    )
  }

  if (!order) {
    return null
  }

  const isClickAndCollect = isOrderClickAndCollect(order)

  const generateCustomerMessage = () => buildPickupReadySms(order)

  const handleCopyMessage = () => {
    const message = generateCustomerMessage()
    navigator.clipboard.writeText(message)
    alert('Message copied to clipboard!')
  }

  const handleOpenSMS = () => {
    const message = generateCustomerMessage()
    const phoneNumber = order.customer.phone.replace(/[^\d+]/g, '') // 숫자와 +만 남기기
    const smsLink = `sms:${phoneNumber}?body=${encodeURIComponent(message)}`
    window.location.href = smsLink
  }

  const patchLedgerStatus = async (
    next: 'approved' | 'processing' | 'shipped' | 'ready_for_collection' | 'collected' | 'delivered'
  ) => {
    if (!canWriteOrders) {
      denyOrderWrite()
      return
    }
    if (!order) return
    if (
      next === 'shipped' &&
      orderRequiresTrackingNumber(order) &&
      !(order.tracking?.number || '').trim()
    ) {
      alert('This order uses tracked shipping. Add a tracking number before marking it as shipped.')
      return
    }
    if (
      (next === 'ready_for_collection' || next === 'collected') &&
      !isOrderClickAndCollect(order)
    ) {
      alert('Ready for collection / Collected are only for Click & Collect orders.')
      return
    }
    if (next === 'delivered' && !orderCanMarkDelivered(order)) {
      alert(
        'Delivered / Complete is only for delivery orders that are already Shipped. Tracked orders also need a tracking number.'
      )
      return
    }
    const previousCompleteSent = Boolean(order.fulfillmentCompleteNotification?.sent)
    setStatusSaving(true)
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next, performedBy }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Update failed')
      }
      if (data.order) {
        mergeOrdersFromServer([data.order])
      }
      if (
        (next === 'collected' || next === 'delivered') &&
        data.order?.fulfillmentCompleteNotification?.sent &&
        !previousCompleteSent
      ) {
        void logAdminActivity({
          action: 'order_fulfillment_complete_notified',
          target: order.id,
          field: 'status',
          oldValue: order.status,
          newValue: next,
          description: `Fulfillment complete email → ${order.customer.email} (${next}, ${data.order.fulfillmentCompleteNotification.audience || 'unknown'})`,
        })
      }
      if (next === 'ready_for_collection') {
        setShowCustomerMessage(true)
      }
      if (typeof data.warning === 'string' && data.warning) {
        alert(data.warning)
      } else if (
        (next === 'collected' || next === 'delivered') &&
        data.order?.fulfillmentCompleteNotification?.sent
      ) {
        alert(
          next === 'collected'
            ? 'Order marked Collected. A collection thank-you email was sent to the customer.'
            : orderRequiresTrackingNumber(order)
              ? 'Order marked Delivered. A delivery thank-you email was sent to the customer.'
              : 'Order marked Complete. A thank-you email was sent to the customer.'
        )
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to update status')
    } finally {
      setStatusSaving(false)
    }
  }

  const handlePrintMessage = () => {
    const message = generateCustomerMessage()
    const printWindow = window.open('', '_blank')
    if (printWindow) {
      printWindow.document.write(`
        <html>
          <head>
            <title>Customer Notification - Order ${order.id}</title>
            <style>
              body {
                font-family: Arial, sans-serif;
                padding: 20px;
                max-width: 600px;
                margin: 0 auto;
              }
              .header {
                border-bottom: 2px solid #333;
                padding-bottom: 10px;
                margin-bottom: 20px;
              }
              .customer-info {
                background: #f5f5f5;
                padding: 15px;
                border-radius: 5px;
                margin-bottom: 20px;
              }
              .message {
                white-space: pre-wrap;
                line-height: 1.6;
                font-size: 14px;
              }
              .footer {
                margin-top: 30px;
                padding-top: 20px;
                border-top: 1px solid #ddd;
                font-size: 12px;
                color: #666;
              }
              @media print {
                body { padding: 0; }
                .no-print { display: none; }
              }
            </style>
          </head>
          <body>
            <div class="header">
              <h1>Customer Notification Message</h1>
              <p><strong>Order ID:</strong> ${order.id}</p>
              <p><strong>Date:</strong> ${new Date().toLocaleString()}</p>
            </div>
            <div class="customer-info">
              <p><strong>Customer:</strong> ${order.customer.name}</p>
              <p><strong>Phone:</strong> ${order.customer.phone}</p>
            </div>
            <div class="message">${message}</div>
            <div class="footer">
              <p>Send this message to the customer via SMS or phone call.</p>
            </div>
          </body>
        </html>
      `)
      printWindow.document.close()
      printWindow.focus()
      setTimeout(() => {
        printWindow.print()
      }, 250)
    }
  }

  return (
    <AdminRoute requiredPermissions={['orders:read']}>
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Header */}
          <div className="mb-8 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={() => router.push('/admin/orders')}
                className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-3xl font-bold text-gray-900">Order {order.id}</h1>
                  {orderIsPreorder && (
                    <span
                      className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold tracking-wide text-amber-900"
                      title="Contains Market S pre-order line(s)"
                    >
                      {MARKET_S_PREORDER_BADGE}
                    </span>
                  )}
                </div>
                <p className="text-gray-500 mt-1">
                  Placed on {new Date(order.createdAtIso).toLocaleString()}
                </p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <span className={`px-3 py-1 text-sm font-medium rounded-full ${
                order.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                order.status === 'paid' ? 'bg-blue-100 text-blue-800' :
                order.status === 'approved' ? 'bg-indigo-100 text-indigo-800' :
                order.status === 'processing' ? 'bg-purple-100 text-purple-800' :
                order.status === 'shipped' ? 'bg-green-100 text-green-800' :
                order.status === 'ready_for_collection' ? 'bg-sky-100 text-sky-800' :
                order.status === 'collected' ? 'bg-teal-100 text-teal-800' :
                order.status === 'delivered' ? 'bg-emerald-100 text-emerald-800' :
                'bg-red-100 text-red-800'
              }`}>
                {order.status.replace(/_/g, ' ').toUpperCase()}
              </span>
              <div className="flex flex-wrap justify-end gap-2">
                {isClickAndCollect ? (
                  <>
                    <button
                      type="button"
                      disabled={
                        !canWriteOrders ||
                        statusSaving ||
                        order.status === 'ready_for_collection' ||
                        order.status === 'collected' ||
                        order.status === 'cancelled'
                      }
                      onClick={() => patchLedgerStatus('ready_for_collection')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-sm font-medium text-sky-900 hover:bg-sky-100 disabled:opacity-50"
                    >
                      <Package className="w-4 h-4" />
                      Ready for collection
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canWriteOrders ||
                        statusSaving ||
                        order.status === 'cancelled' ||
                        (order.status === 'collected' &&
                          !fulfillmentCompleteRetryNeeded(order))
                      }
                      onClick={() => patchLedgerStatus('collected')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-sm font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      {order.status === 'collected' && fulfillmentCompleteRetryNeeded(order)
                        ? 'Retry collection email'
                        : 'Collected'}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={
                        !canWriteOrders ||
                        statusSaving ||
                        order.status === 'processing' ||
                        order.status === 'shipped' ||
                        order.status === 'delivered' ||
                        order.status === 'cancelled'
                      }
                      onClick={() => patchLedgerStatus('processing')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-purple-300 bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 disabled:opacity-50"
                    >
                      <Package className="w-4 h-4" />
                      Ready (processing)
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canWriteOrders ||
                        statusSaving ||
                        order.status === 'shipped' ||
                        order.status === 'delivered' ||
                        order.status === 'cancelled'
                      }
                      onClick={() => patchLedgerStatus('shipped')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-sm font-medium text-green-900 hover:bg-green-100 disabled:opacity-50"
                    >
                      <Truck className="w-4 h-4" />
                      Shipped
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canWriteOrders ||
                        statusSaving ||
                        order.status === 'cancelled' ||
                        (!orderCanMarkDelivered(order) &&
                          !(order.status === 'delivered' && fulfillmentCompleteRetryNeeded(order)))
                      }
                      onClick={() => patchLedgerStatus('delivered')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      {order.status === 'delivered' && fulfillmentCompleteRetryNeeded(order)
                        ? orderRequiresTrackingNumber(order)
                          ? 'Retry delivery email'
                          : 'Retry completion email'
                        : orderRequiresTrackingNumber(order)
                          ? 'Delivered'
                          : 'Complete'}
                    </button>
                  </>
                )}
              </div>
              <p className="max-w-xs text-right text-xs text-gray-500">
                {isClickAndCollect
                  ? 'Ready for collection emails the customer once. Then send the pickup SMS from your phone and ask them to reply with a collection date and time. Mark Collected after pickup to send the thank-you email.'
                  : orderRequiresTrackingNumber(order)
                    ? 'Shipped emails tracking once. After the parcel arrives, mark Delivered to send a thank-you email.'
                    : 'Shipped emails the customer once. After the delivery window, mark Complete to send the thank-you email.'}
              </p>
              {order.fulfillmentCompleteNotification && (
                <p className="max-w-xs text-right text-xs text-gray-500">
                  Completion email:{' '}
                  {order.fulfillmentCompleteNotification.sent
                    ? `sent${order.fulfillmentCompleteNotification.audience ? ` (${order.fulfillmentCompleteNotification.audience})` : ''}`
                    : order.fulfillmentCompleteNotification.status || 'not sent'}
                </p>
              )}
            </div>
          </div>

          <div className="grid lg:grid-cols-3 gap-8">
            {/* Main Content */}
            <div className="lg:col-span-2 space-y-6">
              {/* Order Items */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <Package className="w-5 h-5 text-blue-600" />
                  Order Items
                </h2>
                <div className="divide-y divide-gray-100">
                  {order.items.map((item, index) => (
                    <div key={index} className="py-4">
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-medium text-gray-900">{item.name}</p>
                            <p className="text-sm text-gray-500">Qty: {item.quantity}</p>
                            {formatOrderItemPreorderNote(item) ? (
                              <p className="mt-1 text-xs font-medium text-amber-800">
                                {formatOrderItemPreorderNote(item)}
                              </p>
                            ) : null}
                          </div>
                          <div className="text-right">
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
                                    const isFont = option === 'font'
                                    
                                    return (
                                      <div key={key} className={isFont ? 'space-y-1 pl-2' : 'flex items-center gap-2 pl-2'}>
                                        <div className="flex items-center gap-2">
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
                                        {options.designName && options.designName !== item.name && (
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
                              lines={getOrderItemCustomizationDisplayLines(item.customizations, 'admin')}
                              className="text-xs text-gray-500"
                            />
                          )}
                        </div>
                      )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Customer Information */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <User className="w-5 h-5 text-green-600" />
                  Customer Information
                </h2>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h3 className="font-medium text-gray-900 mb-2">Contact Details</h3>
                    <div className="space-y-2 text-sm text-gray-600">
                      {order.customer.firstName && order.customer.lastName ? (
                        <>
                          <p><span className="font-medium">First Name:</span> {order.customer.firstName}</p>
                          <p><span className="font-medium">Last Name:</span> {order.customer.lastName}</p>
                        </>
                      ) : (
                        <p><span className="font-medium">Name:</span> {order.customer.name}</p>
                      )}
                      <p><span className="font-medium">Email:</span> {order.customer.email}</p>
                      <p><span className="font-medium">Phone:</span> {order.customer.phone}</p>
                    </div>
                  </div>
                  <div>
                    <h3 className="font-medium text-gray-900 mb-2">Shipping Address</h3>
                    <div className="space-y-2 text-sm text-gray-600">
                      {isClickAndCollect ? (
                        <>
                          <p className="font-semibold text-gray-900">Click & Collect (Mansfield)</p>
                          <p>Local pickup – order will be held at the Mansfield store for customer collection.</p>
                          <p className="text-gray-500 text-xs">
                            Customer: {order.customer.name} · {order.customer.phone}
                          </p>
                          <p className="pt-2 font-medium text-gray-900">Customer address</p>
                          <p className="whitespace-pre-line">
                            {order.address?.streetAddress && (order.address.suburb || order.address.state || order.address.postcode)
                              ? [order.address.streetAddress, [order.address.suburb, order.address.state, order.address.postcode, order.address.country].filter(Boolean).join(' ')].join(', ')
                              : (order.address?.asSingleLine || 'No customer address on this order')}
                          </p>
                        </>
                      ) : (
                        <p className="whitespace-pre-line">
                          {order.address.streetAddress && (order.address.suburb || order.address.state || order.address.postcode)
                            ? [order.address.streetAddress, [order.address.suburb, order.address.state, order.address.postcode, order.address.country].filter(Boolean).join(' ')].join(', ')
                            : (order.address.asSingleLine || '')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Order Tracking */}
              <OrderTracking 
                order={order}
                isAdmin={true}
                onAddTrackingNumber={handleAddTrackingNumber}
                onUpdateStatus={handleUpdateDeliveryStatus}
              />

              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-xl font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  <Truck className="w-5 h-5 text-red-600" />
                  AusPost shipping label
                </h2>
                <p className="text-sm text-gray-600 mb-4">
                  Internal packing address PDF for <strong>Avery L7169 / AV959020 A4 4-up</strong>. Choose the sheet
                  position before printing so a partially used label sheet still aligns.
                </p>
                <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  Paid Australia Post labels (with tracking) are created in{' '}
                  <strong>MyPost Business</strong>, then paste the tracking number into the Tracking section above.
                  Mark the order <strong>Shipped</strong> to email the customer.
                  {(() => {
                    const carrier = getShippingCarrierRecommendation(order)
                    if (carrier.key === 'transdirect_metro') {
                      return (
                        <>
                          {' '}
                          This order prefers <strong>Transdirect</strong> (Aramex / Couriers Please) for cost —
                          book there when cheaper, then paste that tracking number here.
                        </>
                      )
                    }
                    if (carrier.key === 'auspost_po_box') {
                      return <> {' '}PO Box / locker — use AusPost only (couriers cannot deliver).</>
                    }
                    return null
                  })()}
                </p>
                {isClickAndCollect ? (
                  <p className="text-sm text-gray-500">Click &amp; Collect — postal label not required.</p>
                ) : (
                  <>
                    {order.ausPostShippingLabel?.status === 'created' ? (
                      <p className="text-sm text-green-700 mb-3">
                        Label on file
                        {order.ausPostShippingLabel.updatedAtIso
                          ? ` · updated ${new Date(order.ausPostShippingLabel.updatedAtIso).toLocaleString()}`
                          : ''}
                        .
                      </p>
                    ) : (
                      <p className="text-sm text-amber-800 mb-3">Not generated yet.</p>
                    )}
                    <div className="mb-3 grid max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-700">Sheet position</label>
                        <select
                          value={labelSlot}
                          onChange={(e) => setLabelSlot(e.target.value as AdminShippingLabelSlot)}
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        >
                          {LABEL_SLOT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-700">Orientation</label>
                        <select
                          value={labelOrientation}
                          onChange={(e) => setLabelOrientation(e.target.value as ShippingLabelOrientation)}
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        >
                          {ORIENTATION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <p className="mb-3 text-xs text-gray-500">
                      Same Avery L7169 paper. Portrait is the existing layout; Landscape rotates content in the cell.
                    </p>
                    <div className="mb-4">
                      <ShippingLabelFromOverrideFields
                        enabled={useCustomFrom}
                        onEnabledChange={setUseCustomFrom}
                        value={fromOverride}
                        onChange={setFromOverride}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={ausPostLabelBusy}
                        onClick={async () => {
                          if (!order) return
                          setAusPostLabelBusy(true)
                          try {
                            const r = await openInternalShippingLabelPdf(order.id, {
                              force: false,
                              slot: labelSlot,
                              orientation: labelOrientation,
                              useCustomFrom,
                              fromOverride: useCustomFrom ? fromOverride : undefined,
                              onOrderMerged: (o) => mergeOrdersFromServer([o]),
                            })
                            if (!r.ok) alert(r.error || 'Failed to generate label.')
                          } finally {
                            setAusPostLabelBusy(false)
                          }
                        }}
                        className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 text-sm font-medium"
                      >
                        {order.ausPostShippingLabel?.status === 'created' ? 'Open label (PDF)' : 'Generate label (PDF)'}
                      </button>
                      <button
                        type="button"
                        disabled={ausPostLabelBusy || order.ausPostShippingLabel?.status !== 'created'}
                        onClick={async () => {
                          if (!order) return
                          setAusPostLabelBusy(true)
                          try {
                            const r = await openInternalShippingLabelPdf(order.id, {
                              force: true,
                              slot: labelSlot,
                              orientation: labelOrientation,
                              useCustomFrom,
                              fromOverride: useCustomFrom ? fromOverride : undefined,
                              onOrderMerged: (o) => mergeOrdersFromServer([o]),
                            })
                            if (!r.ok) alert(r.error || 'Failed to regenerate label.')
                          } finally {
                            setAusPostLabelBusy(false)
                          }
                        }}
                        className="px-4 py-2 bg-white border border-gray-300 text-gray-800 rounded-lg hover:bg-gray-50 disabled:opacity-50 text-sm font-medium"
                      >
                        Regenerate
                      </button>
                      <button
                        type="button"
                        disabled={ausPostLabelBusy || order.ausPostShippingLabel?.status !== 'created'}
                        onClick={async () => {
                          if (!order) return
                          setAusPostLabelBusy(true)
                          try {
                            const res = await fetch(
                              `/api/admin/shipping/auspost/label?orderId=${encodeURIComponent(order.id)}&slot=${encodeURIComponent(labelSlot)}&orientation=${encodeURIComponent(labelOrientation)}`,
                              { credentials: 'same-origin' }
                            )
                            if (!res.ok) {
                              const data = await res.json().catch(() => ({}))
                              alert(typeof data.error === 'string' ? data.error : 'Download failed.')
                              return
                            }
                            const blob = await res.blob()
                            const url = URL.createObjectURL(blob)
                            const a = document.createElement('a')
                            a.href = url
                            a.download = `shipping-label-${order.id.replace(/[^a-zA-Z0-9_-]+/g, '')}.pdf`
                            a.click()
                            window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
                          } finally {
                            setAusPostLabelBusy(false)
                          }
                        }}
                        className="px-4 py-2 bg-white border border-gray-300 text-gray-800 rounded-lg hover:bg-gray-50 disabled:opacity-50 text-sm font-medium"
                      >
                        Download PDF
                      </button>
                    </div>
                    <p className="text-xs text-gray-500 mt-3">
                      PDFs are generated on the server and stored in the order ledger metadata. Regenerate after address or
                      personalization changes.
                    </p>
                  </>
                )}
              </div>

              {/* Order Email Confirmation */}
              <OrderEmailConfirmation 
                order={order}
                isAdmin={true}
                onSendEmail={() => sendOrderConfirmationEmail(order.id)}
                onResendEmail={() => resendOrderConfirmationEmail(order.id)}
              />

              {orderIsPreorder && (
                <div className="bg-white rounded-xl shadow-sm border border-amber-200 p-6">
                  <h2 className="text-lg font-semibold text-gray-900 mb-2">
                    Pre-order ship date update
                  </h2>
                  <p className="text-sm text-gray-600 mb-4">
                    Move ships-from earlier (stock arrived early) or later (delay), update all
                    pre-order lines, and email the customer. Blank note uses an early- or
                    delay-appropriate default. Transit windows still apply after dispatch.
                  </p>
                  {order.preorderDelayNotification?.sent ? (
                    <p className="text-sm text-amber-900 mb-3">
                      Last ship-date notice sent
                      {order.preorderDelayNotification.sentAt
                        ? ` on ${new Date(order.preorderDelayNotification.sentAt).toLocaleString()}`
                        : ''}
                      {order.preorderDelayNotification.newShipsFrom
                        ? ` (ships from ${order.preorderDelayNotification.newShipsFrom})`
                        : ''}
                      .
                    </p>
                  ) : (
                    <p className="text-sm text-gray-500 mb-3">No ship-date notice sent yet for this order.</p>
                  )}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        New ships from (YYYY-MM-DD)
                      </label>
                      <input
                        type="date"
                        value={delayShipsFrom}
                        onChange={(e) => setDelayShipsFrom(e.target.value)}
                        disabled={!canWriteOrders || isSendingDelayEmail}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Note to customer (optional)
                      </label>
                      <textarea
                        value={delayNote}
                        onChange={(e) => setDelayNote(e.target.value)}
                        rows={3}
                        maxLength={500}
                        disabled={!canWriteOrders || isSendingDelayEmail}
                        placeholder="Optional. Blank = auto early-arrival or delay wording from the new date vs current ships-from."
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!canWriteOrders || isSendingDelayEmail || !delayShipsFrom}
                      onClick={async () => {
                        if (!order || !canWriteOrders) {
                          denyOrderWrite()
                          return
                        }
                        if (
                          !confirm(
                            `Email ${order.customer.email} about the new ships-from date ${delayShipsFrom}?`
                          )
                        ) {
                          return
                        }
                        setIsSendingDelayEmail(true)
                        try {
                          const { sendAdminPreorderDelayEmailAction } = await import(
                            '@/app/actions/emails'
                          )
                          const previous = getEarliestPreorderShipsFrom(order.items)
                          const r = await sendAdminPreorderDelayEmailAction({
                            orderId: order.id,
                            newShipsFrom: delayShipsFrom,
                            adminNote: delayNote,
                            orderJson: JSON.stringify(order),
                          })
                          if (!r.ok) {
                            alert(
                              r.error === 'SEND_FAILED'
                                ? 'Email send failed. Check Resend / API key.'
                                : r.error === 'INVALID_DATE'
                                  ? 'Enter a valid ships-from date.'
                                  : r.error === 'NOT_PREORDER'
                                    ? 'This order has no pre-order lines.'
                                    : 'Could not send ship-date email.'
                            )
                            return
                          }
                          mergeOrdersFromServer([r.order])
                          void logAdminActivity({
                            action: 'order_preorder_delay_notified',
                            target: order.id,
                            field: 'preorderShipsFrom',
                            oldValue: previous || '',
                            newValue: delayShipsFrom,
                            description: `Pre-order ship-date email → ${order.customer.email} (ships ${delayShipsFrom})`,
                          })
                          setDelayNote('')
                          alert('Email sent and ships-from updated on pre-order lines.')
                        } finally {
                          setIsSendingDelayEmail(false)
                        }
                      }}
                      className="px-4 py-2 bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-50 text-sm font-medium"
                    >
                      {isSendingDelayEmail ? 'Sending…' : 'Update date & email customer'}
                    </button>
                  </div>
                </div>
              )}

              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  Receipt email (PDF)
                </h2>
                <p className="text-sm text-gray-600 mb-4">
                  {order.paymentMethod === 'bank'
                    ? 'Bank transfer: Confirm Deposit sends a “payment confirmed” email automatically. Use this button if you also want to send the receipt PDF.'
                    : 'Sends the order receipt as a PDF attachment (same as checkout for card payments).'}
                </p>
                {order.receiptEmail?.sent ? (
                  <p className="text-sm text-green-700 mb-3">
                    Sent{order.receiptEmail.sentAt ? ` on ${new Date(order.receiptEmail.sentAt).toLocaleString()}` : ''}.
                  </p>
                ) : (
                  <p className="text-sm text-amber-800 mb-3">Not sent yet.</p>
                )}
                <button
                  type="button"
                  disabled={isSendingReceipt}
                  onClick={async () => {
                    if (!order) return
                    setIsSendingReceipt(true)
                    try {
                      const ok = await sendReceiptEmailFromStore(order.id)
                      alert(ok ? 'Receipt email sent.' : 'Failed to send receipt email.')
                    } finally {
                      setIsSendingReceipt(false)
                    }
                  }}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 text-sm font-medium"
                >
                  {isSendingReceipt ? 'Sending…' : order.receiptEmail?.sent ? 'Send receipt again' : 'Send receipt email'}
                </button>
              </div>
            </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Order Summary */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <DollarSign className="w-5 h-5 text-purple-600" />
                  Order Summary
                </h2>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Platform:</span>
                    <span className="font-medium">
                      {ORDER_PLATFORM_LABEL[order.platformSource ?? 'website']}
                    </span>
                  </div>
                  {order.externalOrderKey ? (
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>External key:</span>
                      <span className="font-mono break-all text-right max-w-[60%]">{order.externalOrderKey}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between">
                    <span className="text-gray-600">Subtotal:</span>
                    <span className="font-medium">${order.subtotal.toFixed(2)}</span>
                  </div>
                  {(order.shippingPrice == null || order.shippingPrice > 0) && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Shipping:</span>
                      <span className="font-medium">${(order.shippingPrice ?? 0).toFixed(2)}</span>
                    </div>
                  )}
                  {order.paymentFee && order.paymentFee > 0 && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Payment Fee:</span>
                      <span className="font-medium">${order.paymentFee.toFixed(2)}</span>
                    </div>
                  )}
                  {/* VIP 등급 할인 표시 */}
                  {order.vipDiscount && order.vipDiscount > 0 && (
                    <div className="flex justify-between text-purple-600 font-medium">
                      <span>VIP {order.vipGradeName || `Grade ${order.vipGradeCode}`} Discount</span>
                      <span>-${order.vipDiscount.toFixed(2)}</span>
                    </div>
                  )}
                  
                  {/* 프로모션 코드 할인 표시 */}
                  {order.promoDiscount && order.promoDiscount > 0 && (
                    <div className="flex justify-between text-green-600 font-medium">
                      <span>Promo Code Discount {order.promoCode ? `(${order.promoCode})` : ''}</span>
                      <span>-${order.promoDiscount.toFixed(2)}</span>
                    </div>
                  )}
                  
                  {/* 총 할인 표시 (VIP + 프로모션) */}
                  {order.discount && order.discount > 0 && (
                    <div className="pt-2 border-t border-gray-200">
                      <div className="flex justify-between text-xs text-gray-500 mb-1">
                        <span>Subtotal + Shipping{order.paymentFee && order.paymentFee > 0 ? ' + Payment Fee' : ''}</span>
                        <span>${(order.subtotal + order.shippingPrice + (order.paymentFee || 0)).toFixed(2)}</span>
                      </div>
                      {order.vipDiscount && order.vipDiscount > 0 && (
                        <div className="flex justify-between text-xs text-purple-600 font-medium">
                          <span>VIP {order.vipGradeName || `Grade ${order.vipGradeCode}`} Discount</span>
                          <span>-${order.vipDiscount.toFixed(2)}</span>
                        </div>
                      )}
                      {order.promoDiscount && order.promoDiscount > 0 && (
                        <div className="flex justify-between text-xs text-green-600 font-medium">
                          <span>Promo Code Discount {order.promoCode ? `(${order.promoCode})` : ''}</span>
                          <span>-${order.promoDiscount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-xs text-gray-700 font-semibold mt-1">
                        <span>Total Discount</span>
                        <span>-${order.discount.toFixed(2)}</span>
                      </div>
                    </div>
                  )}
                  <div className="border-t pt-3 flex justify-between text-base font-semibold">
                    <span>Total:</span>
                    <span>${order.total.toFixed(2)}</span>
                  </div>
                  {order.promoCode && (
                    <div className="mt-2 text-xs text-gray-500">
                      Promo Code: <span className="font-mono font-semibold text-green-600">{order.promoCode}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Payment & Shipping */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-indigo-600" />
                  Payment & Shipping
                </h2>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-gray-600">Payment Method:</span>
                    <span className="font-medium capitalize">{order.paymentMethod}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-gray-600">Shipping Option:</span>
                    <span className="font-medium">
                      {resolveOrderShippingSnapshot(order).shippingOptionName ||
                        formatShippingOption(order.shippingOptionId)}
                    </span>
                    {(() => {
                      const badge = getShippingFulfillmentBadge(order)
                      return (
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      )
                    })()}
                    {(() => {
                      const carrier = getShippingCarrierRecommendation(order)
                      return (
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${carrier.className}`}
                          title={carrier.reason}
                        >
                          Book: {carrier.label}
                        </span>
                      )
                    })()}
                  </div>
                  {(() => {
                    const carrier = getShippingCarrierRecommendation(order)
                    if (carrier.key === 'pickup') return null
                    const pack = carrier.packaging
                    return (
                      <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-2 space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-900">
                          Carrier recommendation (Admin)
                        </p>
                        <p className="text-sm text-indigo-950">{carrier.reason}</p>
                        {pack ? (
                          <p className="text-xs text-indigo-900">
                            Suggested pack:{' '}
                            <span className="font-semibold">{pack.preset.label}</span> ({pack.dimsLabel})
                            {' · '}physical ~{pack.physicalGrams} g
                            {' · '}cubic ~{pack.cubicGrams} g
                            {' · '}
                            <span className="font-semibold">chargeable ~{pack.chargeableGrams} g</span>
                            {' · '}
                            {pack.ausPostBandHint}
                          </p>
                        ) : null}
                        <p className="text-xs text-indigo-800/80">
                          Advisory only — does not change the shipping fee the customer already paid.
                          Use chargeable weight (not physical alone) when quoting Transdirect / MyPost.
                        </p>
                      </div>
                    )
                  })()}
                  {orderIsPreorder ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 space-y-1">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                        Pre-order fulfilment
                      </p>
                      {formatPreorderDispatchSummaryLines(order).map((line) => (
                        <p key={line} className="text-sm text-amber-950">
                          {line}
                        </p>
                      ))}
                      <p className="text-xs text-amber-900/80 pt-1">
                        AusPost transit starts after dispatch (ships-from), not from payment day.
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-gray-600">Delivery window:</span>
                      <span className="font-medium">
                        {resolveOrderShippingSnapshot(order).shippingDeliveryTime}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="text-gray-600">Shipping charged:</span>
                    <span className="font-medium">${Number(order.shippingPrice || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-600">Order Date:</span>
                    <span className="font-medium">
                      {new Date(order.createdAtIso).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-xl font-semibold text-gray-900 mb-4">Quick Actions</h2>
                <div className="space-y-3">
                  {/* ✅ 주문 승인 버튼 추가 */}
                  <button
                    onClick={() => {
                      void handleApproveOrder()
                    }}
                    disabled={!canWriteOrders || statusSaving || order.status === 'approved'}
                    className="w-full px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {order.status === 'approved' ? 'Already Approved' : 'Approve Order'}
                  </button>
                  <button
                    onClick={() => {
                      void patchLedgerStatus('processing')
                    }}
                    disabled={
                      !canWriteOrders ||
                      statusSaving ||
                      order.status === 'processing' ||
                      order.status === 'ready_for_collection' ||
                      order.status === 'collected' ||
                      order.status === 'shipped' ||
                      order.status === 'delivered'
                    }
                    className="w-full px-4 py-2 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Mark as Processing
                  </button>
                  {isClickAndCollect ? (
                    <>
                      <button
                        onClick={() => {
                          void patchLedgerStatus('ready_for_collection')
                        }}
                        disabled={
                          !canWriteOrders ||
                          statusSaving ||
                          order.status === 'ready_for_collection' ||
                          order.status === 'collected' ||
                          order.status === 'cancelled'
                        }
                        className="w-full px-4 py-2 text-sm bg-sky-600 text-white rounded-lg hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        Mark Ready for Collection
                      </button>
                      <button
                        onClick={() => {
                          void patchLedgerStatus('collected')
                        }}
                        disabled={
                          !canWriteOrders ||
                          statusSaving ||
                          order.status === 'cancelled' ||
                          (order.status === 'collected' &&
                            !fulfillmentCompleteRetryNeeded(order))
                        }
                        className="w-full px-4 py-2 text-sm bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        {order.status === 'collected' && fulfillmentCompleteRetryNeeded(order)
                          ? 'Retry collection email'
                          : 'Mark Collected'}
                      </button>
                    </>
                  ) : (
                    <>
                    <button
                      onClick={() => {
                        void patchLedgerStatus('shipped')
                      }}
                      disabled={
                        !canWriteOrders ||
                        statusSaving ||
                        order.status === 'shipped' ||
                        order.status === 'delivered'
                      }
                      className="w-full px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      Mark as Shipped
                    </button>
                    <button
                      onClick={() => {
                        void patchLedgerStatus('delivered')
                      }}
                      disabled={
                        !canWriteOrders ||
                        statusSaving ||
                        order.status === 'cancelled' ||
                        (!orderCanMarkDelivered(order) &&
                          !(order.status === 'delivered' && fulfillmentCompleteRetryNeeded(order)))
                      }
                      className="w-full px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {order.status === 'delivered' && fulfillmentCompleteRetryNeeded(order)
                        ? orderRequiresTrackingNumber(order)
                          ? 'Retry delivery email'
                          : 'Retry completion email'
                        : orderRequiresTrackingNumber(order)
                          ? 'Mark Delivered'
                          : 'Mark Complete'}
                    </button>
                    </>
                  )}
                  {isClickAndCollect && (
                    <button
                      onClick={() => setShowCustomerMessage(true)}
                      className="w-full px-4 py-2 text-sm bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors flex items-center justify-center gap-2"
                    >
                      <MessageSquare className="w-4 h-4" />
                      Send pickup SMS
                    </button>
                  )}
                  <Link
                    href={`/admin/orders/${order.id}/packing-slip`}
                    className="block w-full px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-center transition-colors"
                  >
                    View Packing Slip
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Customer Message Modal */}
        {showCustomerMessage && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                <h2 className="text-2xl font-semibold text-gray-900 flex items-center gap-2">
                  <MessageSquare className="w-6 h-6 text-orange-600" />
                  Pickup ready SMS
                </h2>
                <button
                  onClick={() => setShowCustomerMessage(false)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="p-6 space-y-6">
                {/* Customer Info */}
                <div className="bg-gray-50 rounded-lg p-4">
                  <h3 className="font-semibold text-gray-900 mb-3">Customer Information</h3>
                  <div className="grid md:grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-gray-600">Name:</span>
                      <span className="ml-2 font-medium">{order.customer.name}</span>
                    </div>
                    <div>
                      <span className="text-gray-600">Phone:</span>
                      <span className="ml-2 font-medium">{order.customer.phone}</span>
                    </div>
                    <div>
                      <span className="text-gray-600">Order ID:</span>
                      <span className="ml-2 font-medium">{order.id}</span>
                    </div>
                    <div>
                      <span className="text-gray-600">Order Date:</span>
                      <span className="ml-2 font-medium">
                        {new Date(order.createdAtIso).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Message Preview */}
                <div>
                  <h3 className="font-semibold text-gray-900 mb-3">Message Preview</h3>
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <pre className="whitespace-pre-wrap text-sm text-gray-700 font-sans leading-relaxed">
                      {generateCustomerMessage()}
                    </pre>
                  </div>
                </div>

                {/* Actions */}
                <div className="space-y-3 pt-4 border-t border-gray-200">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <button
                      onClick={handleOpenSMS}
                      className="flex-1 px-4 py-3 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors flex items-center justify-center gap-2 font-medium"
                    >
                      <MessageSquare className="w-4 h-4" />
                      Send SMS (Mobile)
                    </button>
                    <button
                      onClick={handleCopyMessage}
                      className="flex-1 px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
                    >
                      <Copy className="w-4 h-4" />
                      Copy to Clipboard
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={handlePrintMessage}
                      className="flex-1 px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center justify-center gap-2"
                    >
                      <Printer className="w-4 h-4" />
                      Print Message
                    </button>
                    <button
                      onClick={() => setShowCustomerMessage(false)}
                      className="px-4 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors"
                    >
                      Close
                    </button>
                  </div>
                </div>

                {/* Instructions */}
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <p className="text-sm text-blue-800 mb-2">
                    <strong>Instructions:</strong>
                  </p>
                  <ul className="text-sm text-blue-800 space-y-1 list-disc list-inside">
                    <li><strong>Mobile:</strong> Click "Send SMS (Mobile)" to open your SMS app with the pickup-ready message pre-filled. Send it yourself.</li>
                    <li>The message asks the customer to reply with the date and time they plan to collect.</li>
                    <li><strong>Desktop:</strong> Click "Copy to Clipboard" and paste into your messaging app.</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminRoute>
  )
}
