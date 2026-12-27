'use client'

import AdminRoute from '@/components/AdminRoute'
import AdminPageHeader from '@/components/AdminPageHeader'
import {
  useStore,
  ORDER_PLATFORM_LABEL,
  ORDER_PLATFORM_SOURCES,
  type OrderPlatformSource,
  type OrderRecord,
  type OrderStatus,
} from '@/lib/store'
import { orderPlatformBadge, summarizeOrderPersonalization } from '@/lib/adminOrderListUtils'
import { useAdminAuth } from '@/lib/adminAuth'
import { adminHasPermission } from '@/lib/adminPermissionCheck'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Truck, Clock, Search, Home, Printer, Download, ArrowUpDown, Filter, Trash2, Globe, RefreshCcw, Trash, Mail, ArrowRight, Edit, X, Calendar, Package, CreditCard, User, History, FileText, Save, Plus, Loader2, Volume2, Store, RefreshCw, ExternalLink, ChevronDown, MoreHorizontal } from 'lucide-react'
import {
  formatEtsySyncSuccessMessage,
  runEtsyOrderSync,
  startEtsyOAuth,
} from '@/lib/admin/etsyAdminUi'
import { useEtsyOAuthReturn } from '@/components/admin/useEtsyOAuthReturn'
import { playNewOrderChime, unlockNewOrderChime, enableOrderAlertSoundWithTest, isOrderAlertSoundEnabled } from '@/lib/admin/orderAlertSound'
import { openInternalShippingLabelPdf, openInternalShippingLabelsBatchPdf } from '@/lib/admin/shippingLabelClient'
import ManualOrderCreateModal from '@/components/admin/ManualOrderCreateModal'
import QuickShipLabelModal from '@/components/admin/QuickShipLabelModal'
import type { AdminShippingLabelSlot } from '@/lib/shipping/buildAdminShippingLabelPdf'
import type { ShippingLabelOrientation } from '@/lib/shipping/shippingLabelOrientation'
import { selectPostOfficeCutoffOrders } from '@/lib/shipping/postOfficeCutoffBatch'
import { orderRequiresTrackingNumber, isOrderClickAndCollect } from '@/lib/shipping/shippingSnapshot'
import { orderCanMarkDelivered } from '@/lib/orders/fulfillmentCompleteEligibility'
import { logAdminActivity } from '@/lib/logAdminActivity'
import { getShippingFulfillmentBadge } from '@/lib/shipping/shippingFulfillmentBadge'
import { getShippingCarrierRecommendation } from '@/lib/shipping/shippingCarrierRecommend'

const LABEL_SLOT_OPTIONS: Array<{ value: AdminShippingLabelSlot; label: string }> = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' },
]

const LABEL_ORIENTATION_OPTIONS: Array<{ value: ShippingLabelOrientation; label: string }> = [
  { value: 'portrait', label: 'Portrait' },
  { value: 'landscape', label: 'Landscape' },
]

const statusColors: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  paid: 'bg-blue-100 text-blue-800',
  processing: 'bg-purple-100 text-purple-800',
  shipped: 'bg-green-100 text-green-800',
  ready_for_collection: 'bg-sky-100 text-sky-800',
  collected: 'bg-teal-100 text-teal-800',
  delivered: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-800',
  approved: 'bg-indigo-100 text-indigo-800',
}

const paymentMethodColors: Record<string, string> = {
  stripe: 'bg-indigo-100 text-indigo-800',
  bank: 'bg-emerald-100 text-emerald-800',
  card: 'bg-blue-100 text-blue-800',
  paypal: 'bg-sky-100 text-sky-800',
  cash: 'bg-amber-100 text-amber-800',
  marketplace: 'bg-fuchsia-100 text-fuchsia-800',
}

export default function AdminOrdersPage() {
  const {
    orders,
    products,
    updateOrderStatus,
    deleteOrder,
    updateOrderCustomer,
    updateOrderAddress,
    updateOrderItems,
    updateOrderPlatformSource,
    updateOrderDiscounts,
    updateOrderShipping,
    recalculateOrderTotal,
    addOrderNote,
    updateOrderNote,
    deleteOrderNote,
    defaultPageSize,
    refreshOrdersFromStorage,
    mergeOrdersFromServer,
    autoRefreshInterval,
  } = useStore()
  const { adminUser } = useAdminAuth()
  const canWriteOrders = adminHasPermission(adminUser, 'orders:write')

  const denyOrderWrite = () => {
    alert('You do not have permission to modify orders.')
  }

  const [manualModalOpen, setManualModalOpen] = useState(false)
  const [quickShipModalOpen, setQuickShipModalOpen] = useState(false)
  const manualCatalog = useMemo(
    () =>
      products.map((p) => ({
        id: String(p.id),
        name: p.name,
        price: Number(p.price) || 0,
        image: typeof p.image === 'string' ? p.image : '',
        size: typeof p.size === 'string' ? p.size : undefined,
        twoLineSurcharge: typeof p.twoLineSurcharge === 'number' ? p.twoLineSurcharge : undefined,
      })),
    [products]
  )

  const [ledgerSynced, setLedgerSynced] = useState(false)
  const [shippingLabelBusyId, setShippingLabelBusyId] = useState<string | null>(null)
  const [shippingLabelSlot, setShippingLabelSlot] = useState<AdminShippingLabelSlot>('top-left')
  const [shippingLabelOrientation, setShippingLabelOrientation] =
    useState<ShippingLabelOrientation>('portrait')
  const [batchLabelBusy, setBatchLabelBusy] = useState(false)
  const [etsyConn, setEtsyConn] = useState<{
    connected: boolean
    shopName?: string | null
    shopId?: string
  } | null>(null)
  const [etsyBanner, setEtsyBanner] = useState<string | null>(null)
  const [etsySyncBusy, setEtsySyncBusy] = useState(false)
  /** Collapsed by default so the order table is closer to the top (learned 2026-10). */
  const [etsyPanelExpanded, setEtsyPanelExpanded] = useState(false)

  const refreshEtsyStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/integrations/etsy/status', { credentials: 'same-origin' })
      if (!res.ok) {
        setEtsyConn({ connected: false })
        return
      }
      const data = (await res.json().catch(() => ({}))) as {
        connected?: boolean
        shopName?: string | null
        shopId?: string
      }
      if (typeof data.connected !== 'boolean') {
        setEtsyConn({ connected: false })
        return
      }
      setEtsyConn({
        connected: data.connected,
        shopName: data.shopName,
        shopId: data.shopId,
      })
    } catch {
      setEtsyConn({ connected: false })
    }
  }, [])

  useEffect(() => {
    void refreshEtsyStatus()
  }, [refreshEtsyStatus])

  const [refreshBusy, setRefreshBusy] = useState(false)
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null)
  const refreshNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const syncOrdersFromSupabase = useCallback(async (): Promise<{
    ok: boolean
    count: number
    error?: string
  }> => {
    try {
      const res = await fetch('/api/orders', { cache: 'no-store', credentials: 'same-origin' })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        return {
          ok: false,
          count: 0,
          error: data.error || `Could not refresh orders (HTTP ${res.status}).`,
        }
      }
      const data = (await res.json()) as { orders?: OrderRecord[] }
      const list = Array.isArray(data.orders) ? data.orders : []
      if (list.length > 0) {
        mergeOrdersFromServer(list)
      }
      return { ok: true, count: list.length }
    } catch {
      return { ok: false, count: 0, error: 'Network error while refreshing orders.' }
    } finally {
      setLedgerSynced(true)
    }
  }, [mergeOrdersFromServer])

  const runOrdersRefresh = useCallback(async () => {
    if (refreshBusy) return
    setRefreshBusy(true)
    setRefreshNotice(null)
    if (refreshNoticeTimerRef.current) {
      clearTimeout(refreshNoticeTimerRef.current)
      refreshNoticeTimerRef.current = null
    }
    try {
      const result = await syncOrdersFromSupabase()
      refreshOrdersFromStorage()
      if (!result.ok) {
        setRefreshNotice(result.error || 'Refresh failed.')
      } else if (result.count === 0) {
        setRefreshNotice('Using local orders — cloud ledger returned none (or is not configured).')
      } else {
        setRefreshNotice(`Synced ${result.count} order(s) from ledger.`)
      }
      refreshNoticeTimerRef.current = setTimeout(() => {
        setRefreshNotice(null)
        refreshNoticeTimerRef.current = null
      }, 4500)
    } finally {
      setRefreshBusy(false)
    }
  }, [refreshBusy, refreshOrdersFromStorage, syncOrdersFromSupabase])

  useEffect(() => {
    return () => {
      if (refreshNoticeTimerRef.current) clearTimeout(refreshNoticeTimerRef.current)
    }
  }, [])

  useEtsyOAuthReturn({
    enabled: true,
    onBanner: setEtsyBanner,
    afterConnected: async () => {
      await refreshEtsyStatus()
      await syncOrdersFromSupabase()
    },
  })

  // Supabase ledger first — avoid refreshOrdersFromStorage() overwriting in-memory orders with stale
  // localStorage before mergeOrdersFromServer persists (previously queueMicrotask-only LS write).
  useEffect(() => {
    void (async () => {
      await syncOrdersFromSupabase()
      refreshOrdersFromStorage()
    })()
    const pollMs = autoRefreshInterval > 0 ? autoRefreshInterval : 15000
    const id = window.setInterval(() => {
      void syncOrdersFromSupabase()
    }, pollMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void (async () => {
          await syncOrdersFromSupabase()
          refreshOrdersFromStorage()
        })()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshOrdersFromStorage, syncOrdersFromSupabase, autoRefreshInterval])

  useEffect(() => {
    if (isOrderAlertSoundEnabled()) return
    const onFirstClick = () => {
      void unlockNewOrderChime()
      window.removeEventListener('click', onFirstClick, true)
    }
    window.addEventListener('click', onFirstClick, true)
    return () => window.removeEventListener('click', onFirstClick, true)
  }, [])

  const baselineReadyRef = useRef(false)
  const knownOrderIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (!ledgerSynced) return
    if (!baselineReadyRef.current) {
      knownOrderIdsRef.current = new Set(orders.map((o) => o.id))
      baselineReadyRef.current = true
      return
    }
    for (const o of orders) {
      if (knownOrderIdsRef.current.has(o.id)) continue
      knownOrderIdsRef.current.add(o.id)
      if ((o.status === 'paid' || o.status === 'pending') && isOrderAlertSoundEnabled()) {
        playNewOrderChime()
      }
    }
  }, [orders, ledgerSynced])

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'selpic-store') {
        refreshOrdersFromStorage()
      }
    }
    const handleOrdersUpdated = () => refreshOrdersFromStorage()
    window.addEventListener('storage', handleStorage)
    window.addEventListener('selpic-store-orders-updated', handleOrdersUpdated)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('selpic-store-orders-updated', handleOrdersUpdated)
    }
  }, [refreshOrdersFromStorage])
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [shippingFilter, setShippingFilter] = useState<string>('')
  const [paymentFilter, setPaymentFilter] = useState<string>('')
  const [platformFilter, setPlatformFilter] = useState<string>('')
  const [dateFrom, setDateFrom] = useState<string>('')
  const [dateTo, setDateTo] = useState<string>('')
  const [minTotal, setMinTotal] = useState<string>('')
  const [maxTotal, setMaxTotal] = useState<string>('')
  const [vipFilter, setVipFilter] = useState<string>('')
  const [promoFilter, setPromoFilter] = useState<string>('')
  const [preorderFilter, setPreorderFilter] = useState<string>('')
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)
  const [labelsMenuOpen, setLabelsMenuOpen] = useState(false)
  const labelsMenuRef = useRef<HTMLDivElement | null>(null)
  const [sortDesc, setSortDesc] = useState<boolean>(true)
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [selectAll, setSelectAll] = useState(false)
  const [editingOrder, setEditingOrder] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState<string | null>(null)
  const [showNotes, setShowNotes] = useState<string | null>(null)
  /** Which order row has the Actions ⋯ menu open (History / Notes). */
  const [rowActionsMenuId, setRowActionsMenuId] = useState<string | null>(null)
  const [newNote, setNewNote] = useState('')
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [pageSize, setPageSize] = useState<number>(defaultPageSize)

  useEffect(() => {
    if (!labelsMenuOpen) return
    const onPointerDown = (e: MouseEvent) => {
      const el = labelsMenuRef.current
      if (el && !el.contains(e.target as Node)) setLabelsMenuOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLabelsMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [labelsMenuOpen])

  useEffect(() => {
    if (!rowActionsMenuId) return
    const onPointerDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (t && !t.closest(`[data-row-actions="${rowActionsMenuId}"]`)) {
        setRowActionsMenuId(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRowActionsMenuId(null)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [rowActionsMenuId])
  
  const selectedIds = Object.keys(selected).filter(id => selected[id])
  const performedBy = adminUser?.username || 'admin'
  const persistOrderPayloadToLedger = useCallback(
    async (orderId: string) => {
      const latest = useStore.getState().orders.find((o) => o.id === orderId)
      if (!latest) return
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: latest }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Failed to persist order changes.')
      }
      if (data.order) {
        mergeOrdersFromServer([data.order])
      }
    },
    [mergeOrdersFromServer]
  )

  const persistAfterLocalEdit = useCallback(
    (orderId: string) => {
      void persistOrderPayloadToLedger(orderId).catch((e) => {
        void syncOrdersFromSupabase()
        alert(e instanceof Error ? e.message : 'Failed to save order changes')
      })
    },
    [persistOrderPayloadToLedger, syncOrdersFromSupabase]
  )

  const persistStatusToLedger = useCallback(
    async (orderId: string, status: OrderStatus) => {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, performedBy }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Failed to persist order status.')
      }
      if (data.order) {
        mergeOrdersFromServer([data.order])
      }
      if (typeof data.warning === 'string' && data.warning) {
        alert(data.warning)
      }
      return data.order as OrderRecord | undefined
    },
    [mergeOrdersFromServer, performedBy]
  )

  const applyStatusChange = useCallback(
    async (orderId: string, status: OrderStatus) => {
      if (!canWriteOrders) {
        denyOrderWrite()
        return
      }
      const current = orders.find((o) => o.id === orderId)
      if (
        status === 'shipped' &&
        current &&
        orderRequiresTrackingNumber(current) &&
        !(current.tracking?.number || '').trim()
      ) {
        alert(
          `Order ${orderId}: tracked shipping requires a tracking number before marking as shipped.`
        )
        return
      }
      if (
        (status === 'ready_for_collection' || status === 'collected') &&
        current &&
        !isOrderClickAndCollect(current)
      ) {
        alert(
          `Order ${orderId}: Ready for collection / Collected are only for Click & Collect orders.`
        )
        return
      }
      if (status === 'delivered' && current && !orderCanMarkDelivered(current)) {
        alert(
          `Order ${orderId}: Delivered / Complete is only for delivery orders that are already Shipped. Tracked orders also need a tracking number.`
        )
        return
      }
      // Dispatch / completion emails are server-owned (status + send + dedupe).
      if (
        status === 'shipped' ||
        status === 'ready_for_collection' ||
        status === 'collected' ||
        status === 'delivered'
      ) {
        try {
          const saved = await persistStatusToLedger(orderId, status)
          if (
            (status === 'collected' || status === 'delivered') &&
            saved?.fulfillmentCompleteNotification?.sent &&
            !current?.fulfillmentCompleteNotification?.sent
          ) {
            void logAdminActivity({
              action: 'order_fulfillment_complete_notified',
              target: orderId,
              field: 'status',
              oldValue: current?.status,
              newValue: status,
              description: `Fulfillment complete email → ${saved.customer?.email || current?.customer?.email || ''} (${status}, ${saved.fulfillmentCompleteNotification.audience || 'unknown'})`,
            })
          }
        } catch (e) {
          void syncOrdersFromSupabase()
          alert(e instanceof Error ? e.message : 'Failed to save status')
        }
        return
      }

      // Keep existing local side effects for non-shipping status changes.
      updateOrderStatus(orderId, status, performedBy)
      try {
        await persistStatusToLedger(orderId, status)
      } catch (e) {
        // Roll back to canonical server state when persistence fails.
        void syncOrdersFromSupabase()
        alert(e instanceof Error ? e.message : 'Failed to save status')
      }
    },
    [orders, performedBy, persistStatusToLedger, syncOrdersFromSupabase, updateOrderStatus, canWriteOrders]
  )

  /** Admin orders UI is English-only; storefront `language` does not apply here. */
  const isKo = false
  const T = isKo
    ? {
        title: '주문 관리',
        refresh: '새로고침',
        dashboard: '대시보드',
        all: '전체',
        printSlips: '패킹 슬립 출력',
        printLabels4up: '배송 라벨 (4-up)',
        printCutoffBatch: '컷오프 배치 (어제 10시→오늘 8시)',
        labelsMenu: '라벨',
        export: '내보내기',
        exportSelected: '선택 항목 내보내기',
        exportAll: '전체 내보내기',
        setProcessing: '처리중으로 변경',
        setShipped: '배송으로 변경',
        cancel: '취소',
        searchPlaceholder: '주문번호 또는 이메일 검색',
        statusAll: '전체 상태',
        pending: '대기',
        paid: '결제완료',
        approved: '승인됨',
        processing: '처리중',
        shipped: '배송',
        readyForCollection: '수령 준비 완료',
        collected: '수령 완료',
        delivered: '배달 완료',
        cancelled: '취소',
        sortByDate: '날짜 정렬',
        newest: '(최신순)',
        oldest: '(오래된순)',
        allShipping: '전체 배송',
        freeDelivery: '무료 배송',
        standardLetter: 'Standard Letter',
        trackedLetter: 'Tracked Letter',
        expressPost: 'Express Post',
        parcelPost: 'Parcel Post (Goods)',
        localPickup: 'Click & Collect',
        allPayments: '전체 결제',
        card: '신용카드',
        paypal: '페이팔',
        bank: '계좌이체',
        cash: '현장결제',
        minTotal: '최소 금액',
        maxTotal: '최대 금액',
        clear: '초기화',
        exportCsv: 'CSV 내보내기',
        saveViewAs: 'Save view as...',
        saveView: 'Save view',
        table: {
          order: '주문',
          customer: '고객',
          items: '항목',
          personalization: '개인화(이름 등)',
          total: '합계',
          payment: '결제수단',
          shipping: '배송',
          status: '상태',
          actions: '작업',
          followUp: '처리',
          subtotal: '소계',
          shippingLabel: '배송 라벨',
        },
        markPaid: '입금확인 → Paid',
        confirmMarkPaid: '이 주문의 입금을 확인하고 상태를 Paid로 변경할까요?',
        delete: '삭제',
        confirmDelete: '이 주문을 삭제할까요? 이 작업은 되돌릴 수 없습니다.',
        packingSlip: '패킹 슬립',
        noOrders: '주문이 없습니다',
        advancedFilters: '고급 필터',
        dateFrom: '시작일',
        dateTo: '종료일',
        bulkActions: '일괄 작업',
        bulkStatusChange: '상태 변경',
        bulkDelete: '일괄 삭제',
        bulkEmailResend: '이메일 재발송',
        editOrder: '주문 수정',
        orderHistory: '주문 이력',
        adminNotes: '관리자 메모',
        addNote: '메모 추가',
        notePlaceholder: '메모를 입력하세요...',
        save: '저장',
        close: '닫기'
      }
    : {
        title: 'Orders',
        refresh: 'Refresh',
        dashboard: 'Dashboard',
        all: 'All',
        printSlips: 'Print Slips',
        printLabels4up: 'Print labels (4-up)',
        printCutoffBatch: 'Print cut-off batch',
        labelsMenu: 'Labels',
        export: 'Export',
        exportSelected: 'Export Selected',
        exportAll: 'Export All',
        setProcessing: 'Set Processing',
        setShipped: 'Set Shipped',
        cancel: 'Cancel',
        searchPlaceholder: 'Search by Order ID or Email',
        statusAll: 'All Statuses',
        pending: 'Pending',
        paid: 'Paid',
        approved: 'Approved',
        processing: 'Processing',
        shipped: 'Shipped',
        readyForCollection: 'Ready for collection',
        collected: 'Collected',
        delivered: 'Delivered',
        cancelled: 'Cancelled',
        sortByDate: 'Sort by Date',
        newest: '(Newest)',
        oldest: '(Oldest)',
        allShipping: 'All Shipping',
        freeDelivery: 'Free Delivery',
        standardLetter: 'Standard Letter',
        trackedLetter: 'Tracked Letter',
        expressPost: 'Express Post',
        parcelPost: 'Parcel Post (Goods)',
        localPickup: 'Click & Collect',
        allPayments: 'All Payments',
        card: 'Credit Card',
        paypal: 'PayPal',
        bank: 'Bank Transfer',
        cash: 'Cash on Delivery',
        minTotal: 'Min Total',
        maxTotal: 'Max Total',
        clear: 'Clear',
        exportCsv: 'Export CSV',
        saveViewAs: 'Save view as...',
        saveView: 'Save View',
        table: {
          order: 'Order',
          customer: 'Customer',
          items: 'Items',
          personalization: 'Personalization',
          total: 'Total',
          payment: 'Payment',
          shipping: 'Shipping',
          status: 'Status',
          actions: 'Actions',
          followUp: 'Follow-up',
          subtotal: 'Subtotal',
          shippingLabel: 'Label',
        },
        markPaid: 'Confirm Deposit → Paid',
        confirmMarkPaid: 'Confirm this deposit and set order status to Paid?',
        delete: 'Delete',
        confirmDelete: 'Delete this order? This action cannot be undone.',
        packingSlip: 'Packing Slip',
        noOrders: 'No orders yet',
        advancedFilters: 'Advanced Filters',
        dateFrom: 'Date From',
        dateTo: 'Date To',
        bulkActions: 'Bulk Actions',
        bulkStatusChange: 'Change Status',
        bulkDelete: 'Bulk Delete',
        bulkEmailResend: 'Resend Emails',
        editOrder: 'Edit Order',
        orderHistory: 'Order History',
        adminNotes: 'Admin Notes',
        addNote: 'Add Note',
        notePlaceholder: 'Enter note...',
        save: 'Save',
        close: 'Close'
      }

  const filtered = useMemo(() => {
    let filteredOrders = orders.filter(o => {
      const c = o.customer
      const tQuery = query.trim().toLowerCase()
      const queryDigitsRaw = (query.match(/\d+/g) || []).join('')
      const queryDigits = queryDigitsRaw.replace(/^\+?61/, '0')
      const customerPhoneDigitsRaw = (c?.phone || '').replace(/\D/g, '')
      const customerPhoneDigits = customerPhoneDigitsRaw.replace(/^\+?61/, '0')
      const matchPhone = queryDigits.length > 0 && customerPhoneDigits.includes(queryDigits)
      const email = (c?.email || '').toLowerCase()
      const name = (c?.name || '').toLowerCase()
      const matchQuery = !tQuery ||
        o.id.toLowerCase().includes(tQuery) ||
        email.includes(tQuery) ||
        name.includes(tQuery) ||
        matchPhone
      
      const matchStatus = !statusFilter || o.status === statusFilter
      const matchShipping = !shippingFilter
        ? true
        : shippingFilter === 'free-delivery'
          ? o.shippingPrice === 0
          : o.shippingOptionId === shippingFilter
      const matchPayment = !paymentFilter || o.paymentMethod === paymentFilter
      const plat = (o.platformSource || 'website') as OrderPlatformSource
      const matchPlatform = !platformFilter || plat === platformFilter
      const orderDate = new Date(o.createdAtIso)
      const fromDate = dateFrom ? new Date(dateFrom) : null
      const toDate = dateTo ? new Date(dateTo + 'T23:59:59') : null
      const matchDateFrom = !fromDate || orderDate >= fromDate
      const matchDateTo = !toDate || orderDate <= toDate
      
      const min = minTotal ? parseFloat(minTotal) : null
      const max = maxTotal ? parseFloat(maxTotal) : null
      const matchMinTotal = min === null || o.total >= min
      const matchMaxTotal = max === null || o.total <= max
      
      const matchVip = !vipFilter || (vipFilter === 'with' && o.vipGradeCode !== undefined) || (vipFilter === 'without' && o.vipGradeCode === undefined)
      const matchPromo = !promoFilter || (promoFilter === 'with' && o.promoCode) || (promoFilter === 'without' && !o.promoCode)
      const orderIsPreorder =
        o.hasPreorderItems === true ||
        (Array.isArray(o.items) && o.items.some((it) => it?.salesModeAtOrder === 'preorder'))
      const matchPreorder =
        !preorderFilter ||
        (preorderFilter === 'with' && orderIsPreorder) ||
        (preorderFilter === 'without' && !orderIsPreorder)
      
      return matchQuery && matchStatus && matchShipping && matchPayment && matchPlatform && matchDateFrom && matchDateTo && matchMinTotal && matchMaxTotal && matchVip && matchPromo && matchPreorder
    })
    
    return filteredOrders.sort((a, b) => {
      const aTime = new Date(a.createdAtIso).getTime()
      const bTime = new Date(b.createdAtIso).getTime()
      return sortDesc ? bTime - aTime : aTime - bTime
    })
  }, [orders, query, statusFilter, shippingFilter, paymentFilter, platformFilter, dateFrom, dateTo, minTotal, maxTotal, vipFilter, promoFilter, preorderFilter, sortDesc])

  // 페이지네이션 계산
  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(filtered.length / pageSize) || 1)
  }, [filtered.length, pageSize])

  useEffect(() => {
    // 필터가 바뀌면 첫 페이지로 이동
    setCurrentPage(1)
  }, [query, statusFilter, shippingFilter, paymentFilter, platformFilter, dateFrom, dateTo, minTotal, maxTotal, vipFilter, promoFilter, preorderFilter, sortDesc, pageSize])

  useEffect(() => {
    // 현재 페이지가 범위를 벗어나면 조정
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    const end = start + pageSize
    return filtered.slice(start, end)
  }, [filtered, currentPage, pageSize])

  // 현재 페이지의 선택 상태로 selectAll 동기화
  useEffect(() => {
    const allSelectedCurrentPage = paginated.length > 0 && paginated.every(o => selected[o.id])
    if (selectAll !== allSelectedCurrentPage) {
      setSelectAll(allSelectedCurrentPage)
    }
  }, [paginated, selected, selectAll])

  const exportCsv = () => {
    const header = [
      'Order ID','Date','Customer Name','Email','Phone','Status','Subtotal','Shipping','Total','Shipping Option','Address','Items'
    ]
    const rows = filtered.map(o => [
      o.id,
      new Date(o.createdAtIso).toLocaleString(),
      o.customer.name,
      o.customer.email,
      o.customer.phone,
      o.status,
      o.subtotal.toFixed(2),
      o.shippingPrice.toFixed(2),
      o.total.toFixed(2),
      o.shippingOptionId,
      o.address.asSingleLine,
      o.items.map(it => `${it.name} x ${it.quantity}`).join('; ')
    ])
    const csv = [header, ...rows]
      .map(row => row.map(field => `"${String(field).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `orders_${new Date().toISOString().slice(0,10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('')
    setShippingFilter('')
    setPaymentFilter('')
    setPlatformFilter('')
    setDateFrom('')
    setDateTo('')
    setMinTotal('')
    setMaxTotal('')
    setVipFilter('')
    setPromoFilter('')
    setPreorderFilter('')
  }

  const toggleAll = (checked: boolean) => {
    const next: Record<string, boolean> = {}
    paginated.forEach(o => { next[o.id] = checked })
    setSelected(next)
  }

  const toggleOne = (id: string, checked: boolean) => {
    setSelected(prev => ({ ...prev, [id]: checked }))
  }

  const bulkPrint = () => {
    const ids = selectedIds.length ? selectedIds : filtered.map(o => o.id)
    if (ids.length === 0) {
      alert(isKo ? '출력할 주문이 없습니다.' : 'There are no orders to print.')
      return
    }
    const url = `/admin/orders/packing-slips?ids=${encodeURIComponent(ids.join(','))}`
    window.open(url, '_blank')
  }

  const bulkPrintShippingLabels = () => {
    const ids = selectedIds.length ? selectedIds : []
    if (ids.length === 0) {
      alert(
        isKo
          ? '배송 라벨을 인쇄할 주문을 선택해주세요.'
          : 'Select one or more orders to print shipping labels.'
      )
      return
    }
    if (ids.length > 40) {
      alert(
        isKo
          ? '한 번에 최대 40건까지 인쇄할 수 있습니다.'
          : 'You can print at most 40 shipping labels per batch.'
      )
      return
    }
    const sheets = Math.ceil(ids.length / 4)
    if (
      !confirm(
        isKo
          ? `선택한 ${ids.length}건을 Avery L7169(4-up) PDF로 인쇄할까요?\n예상 용지: 약 ${sheets}장\n(Click & Collect는 자동 제외)`
          : `Print ${ids.length} selected order(s) as Avery L7169 4-up PDF?\nApprox. sheets: ${sheets}\n(Click & Collect orders are skipped)`
      )
    ) {
      return
    }
    void (async () => {
      setBatchLabelBusy(true)
      try {
        const r = await openInternalShippingLabelsBatchPdf(ids, {
          onOrdersMerged: (orders) => mergeOrdersFromServer(orders),
        })
        if (!r.ok) {
          window.alert(r.error || 'Failed to open labels PDF')
          return
        }
        const skippedCc = r.skippedClickCollect?.length || 0
        const skippedMissing = r.skippedMissing || 0
        if (skippedCc > 0 || skippedMissing > 0) {
          window.alert(
            [
              `Printed ${r.labelCount ?? 0} label(s) on ${r.pageCount ?? 0} A4 sheet(s).`,
              skippedCc ? `Skipped Click & Collect: ${skippedCc}` : null,
              skippedMissing ? `Missing orders: ${skippedMissing}` : null,
            ]
              .filter(Boolean)
              .join('\n')
          )
        }
      } finally {
        setBatchLabelBusy(false)
      }
    })()
  }

  /** Daily post-office run: yesterday 10:00 → today 08:00 (Brisbane). Urgent orders use row Print label. */
  const printPostOfficeCutoffBatch = () => {
    const { window, orders: batchOrders } = selectPostOfficeCutoffOrders(orders)
    if (batchOrders.length === 0) {
      alert(
        [
          'No orders in the cut-off window for Avery labels.',
          `Window: ${window.labelEn}`,
          'Includes: paid / processing / approved, not yet labeled, not Click & Collect.',
          'For urgent orders outside this window, select them and use Print labels (4-up), or Print label on a row.',
        ].join('\n')
      )
      return
    }
    if (batchOrders.length > 40) {
      alert(
        `Cut-off batch has ${batchOrders.length} orders (max 40 per PDF). Print in two runs or narrow the set.`
      )
      return
    }
    const sheets = Math.ceil(batchOrders.length / 4)
    if (
      !confirm(
        [
          `Print post-office cut-off batch?`,
          `Window: ${window.labelEn}`,
          `Orders: ${batchOrders.length} → ~${sheets} A4 sheet(s)`,
          `Skips: Click & Collect, pending/cancelled/shipped, already-labeled.`,
          `Urgent extras: use row Print label or Print labels (4-up).`,
        ].join('\n')
      )
    ) {
      return
    }
    void (async () => {
      setBatchLabelBusy(true)
      try {
        const ids = batchOrders.map((o) => o.id)
        const r = await openInternalShippingLabelsBatchPdf(ids, {
          onOrdersMerged: (updated) => mergeOrdersFromServer(updated),
        })
        if (!r.ok) {
          globalThis.alert(r.error || 'Failed to open cut-off labels PDF')
          return
        }
        globalThis.alert(
          `Cut-off batch: ${r.labelCount ?? 0} label(s) on ${r.pageCount ?? 0} A4 sheet(s).\n${window.labelEn}`
        )
      } finally {
        setBatchLabelBusy(false)
      }
    })()
  }

  const bulkStatusChange = (status: 'processing' | 'shipped' | 'cancelled') => {
    if (!canWriteOrders) {
      denyOrderWrite()
      return
    }
    if (selectedIds.length === 0) {
      alert(isKo ? '선택한 주문이 없습니다.' : 'No orders selected.')
      return
    }
    if (status === 'shipped') {
      const blocked = selectedIds.filter((id) => {
        const o = orders.find((ord) => ord.id === id)
        return (
          o &&
          orderRequiresTrackingNumber(o) &&
          !(o.tracking?.number || '').trim()
        )
      })
      if (blocked.length > 0) {
        alert(
          `${blocked.length} selected order(s) use tracked shipping and are missing a tracking number. Add tracking first, then mark shipped.`
        )
        return
      }
    }
    if (confirm(isKo ? `${selectedIds.length}개의 주문을 ${status} 상태로 변경하시겠습니까?` : `Change ${selectedIds.length} orders to ${status}?`)) {
      selectedIds.forEach((id) => {
        void applyStatusChange(id, status)
      })
      setSelected({})
      setSelectAll(false)
    }
  }

  const bulkDelete = () => {
    if (!canWriteOrders) {
      denyOrderWrite()
      return
    }
    if (selectedIds.length === 0) {
      alert(isKo ? '선택한 주문이 없습니다.' : 'No orders selected.')
      return
    }
    if (confirm(isKo ? `${selectedIds.length}개의 주문을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.` : `Delete ${selectedIds.length} orders? This action cannot be undone.`)) {
      selectedIds.forEach(id => {
        deleteOrder(id, performedBy)
      })
      setSelected({})
      setSelectAll(false)
    }
  }

  const handleSaveOrder = (orderId: string, formData: any) => {
    if (!canWriteOrders) {
      denyOrderWrite()
      return
    }
    if (formData.customer) {
      updateOrderCustomer(orderId, formData.customer, performedBy)
    }
    if (formData.address) {
      updateOrderAddress(orderId, formData.address, performedBy)
    }
    if (formData.platformSource) {
      updateOrderPlatformSource(orderId, formData.platformSource as OrderPlatformSource, performedBy)
    }
    if (Array.isArray(formData.items)) {
      updateOrderItems(orderId, formData.items, performedBy)
    }
    if (formData.discounts) {
      updateOrderDiscounts(orderId, formData.discounts, performedBy)
    }
    if (formData.shipping) {
      updateOrderShipping(orderId, formData.shipping.shippingOptionId, formData.shipping.shippingOptionName, performedBy)
    }
    persistAfterLocalEdit(orderId)
    setEditingOrder(null)
  }

  const handleAddNote = (orderId: string) => {
    if (newNote.trim()) {
      addOrderNote(orderId, newNote.trim(), performedBy)
      setNewNote('')
      persistAfterLocalEdit(orderId)
    }
  }

  const currentOrder = editingOrder ? orders.find(o => o.id === editingOrder) : null
  const historyOrder = showHistory ? orders.find(o => o.id === showHistory) : null
  const notesOrder = showNotes ? orders.find(o => o.id === showNotes) : null

  const getPaymentMethodLabel = (order: any) => {
    const method = String(order?.paymentMethod || '').toLowerCase()
    if (method === 'stripe') return 'Stripe'
    if (method === 'marketplace') return String(order?.paymentMethodName || 'Marketplace').trim() || 'Marketplace'
    if (method === 'bank') return T.bank
    if (method === 'card') return T.card
    if (method === 'paypal') return T.paypal
    if (method === 'cash') return T.cash
    const fallback = String(order?.paymentMethodName || method || 'Unknown').trim()
    return fallback || 'Unknown'
  }

  return (
    <AdminRoute requiredPermissions={['orders:read']}>
      <div className="min-h-screen bg-gray-50">
        <AdminPageHeader
          title={T.title}
          icon={<Truck className="w-6 h-6" />}
          showBackButton={true}
          backUrl="/admin/dashboard"
          backLabel={T.dashboard}
          showHomepageLink={false}
          showLanguageSelector={false}
        />

        {!canWriteOrders && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Read-only access — you can view orders but cannot change status, edit, or delete them.
            </p>
          </div>
        )}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="rounded-xl border border-violet-200 bg-gradient-to-r from-violet-50 via-white to-white px-3 py-2 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEtsyPanelExpanded((v) => !v)}
                className="inline-flex min-w-0 items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-violet-50/80"
                aria-expanded={etsyPanelExpanded}
                title={etsyPanelExpanded ? (isKo ? 'Etsy 패널 접기' : 'Collapse Etsy panel') : (isKo ? 'Etsy 패널 펼치기' : 'Expand Etsy panel')}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white shadow-sm">
                  <Store className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-violet-800">
                    Etsy
                  </span>
                  <span className="block truncate text-xs text-gray-600">
                    {etsyConn === null
                      ? isKo
                        ? '확인 중…'
                        : 'Checking…'
                      : etsyConn.connected
                        ? isKo
                          ? `연결됨${etsyConn.shopName ? ` · ${etsyConn.shopName}` : ''}`
                          : `Connected${etsyConn.shopName ? ` · ${etsyConn.shopName}` : ''}`
                        : isKo
                          ? '미연결'
                          : 'Not connected'}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-violet-700 transition-transform ${etsyPanelExpanded ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </button>
              <div className="flex flex-wrap items-center gap-1.5">
                {etsyConn?.connected ? (
                  <button
                    type="button"
                    disabled={etsySyncBusy}
                    onClick={() => {
                      void (async () => {
                        setEtsySyncBusy(true)
                        setEtsyBanner(null)
                        try {
                          const result = await runEtsyOrderSync()
                          if (!result.ok) {
                            setEtsyBanner(result.error ?? 'Sync failed.')
                            return
                          }
                          setEtsyBanner(
                            formatEtsySyncSuccessMessage(result.imported, result.scanned, result.sinceDays)
                          )
                          await syncOrdersFromSupabase()
                        } finally {
                          setEtsySyncBusy(false)
                        }
                      })()
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-violet-700 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${etsySyncBusy ? 'animate-spin' : ''}`} aria-hidden />
                    {etsySyncBusy
                      ? isKo
                        ? '가져오는 중…'
                        : 'Syncing…'
                      : isKo
                        ? '가져오기'
                        : 'Sync'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startEtsyOAuth('/admin/orders')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-medium text-violet-900 shadow-sm hover:bg-violet-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    {isKo ? '연결' : 'Connect'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQuickShipModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 shadow-sm hover:bg-emerald-50"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden />
                  {isKo ? '빠른 발송' : 'Quick ship'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!canWriteOrders) {
                      denyOrderWrite()
                      return
                    }
                    setManualModalOpen(true)
                  }}
                  disabled={!canWriteOrders}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  {isKo ? '수동 추가' : 'Add order'}
                </button>
              </div>
            </div>
            {etsyBanner ? (
              <div className="mt-2 rounded-lg border border-violet-200 bg-white/80 px-3 py-1.5 text-xs text-gray-800">
                {etsyBanner}
              </div>
            ) : null}
            {etsyPanelExpanded ? (
              <div className="mt-2 border-t border-violet-100 pt-2 text-sm text-gray-600">
                <p>
                  {etsyConn === null
                    ? isKo
                      ? 'Etsy 연결 상태를 확인하는 중…'
                      : 'Checking Etsy connection…'
                    : etsyConn.connected
                      ? isKo
                        ? `연결됨${etsyConn.shopName ? ` · ${etsyConn.shopName}` : ''}${etsyConn.shopId ? ` (shop ${etsyConn.shopId})` : ''}.`
                        : `Connected${etsyConn.shopName ? ` · ${etsyConn.shopName}` : ''}${etsyConn.shopId ? ` (shop ${etsyConn.shopId})` : ''}.`
                      : isKo
                        ? 'Etsy 샵이 연결되지 않았습니다.'
                        : 'Etsy shop is not connected.'}
                </p>
                <p className="mt-1 text-xs text-violet-800/90">
                  <Link href="/admin/integrations" className="font-medium underline hover:text-violet-950">
                    {isKo ? 'Integrations (연결·설정)' : 'Integrations (connect & settings)'}
                  </Link>
                </p>
              </div>
            ) : null}
          </div>
        </div>

        <QuickShipLabelModal
          open={quickShipModalOpen}
          onClose={() => setQuickShipModalOpen(false)}
          mergeOrdersFromServer={mergeOrdersFromServer}
          onCreated={() => {
            void syncOrdersFromSupabase()
          }}
        />

        <ManualOrderCreateModal
          open={manualModalOpen}
          onClose={() => setManualModalOpen(false)}
          products={manualCatalog}
          onCreated={(order) => {
            mergeOrdersFromServer([order])
            void syncOrdersFromSupabase()
          }}
        />

        {!isOrderAlertSoundEnabled() && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <span className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 shrink-0" />
                {isKo
                  ? '새 주문(결제 완료·무통장 대기)이 들어오면 알림 효과음이 납니다. 브라우저 정책상 한 번 클릭하거나 아래 버튼으로 재생을 허용해 주세요. 효과음 파일: public/sounds/new-order-alert.mp3'
                  : 'Plays your order alert sound when a new pending or paid order arrives. Click once or use the button below. Sound file: public/sounds/new-order-alert.mp3'}
              </span>
              <button
                type="button"
                className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-white hover:bg-amber-700"
                onClick={() => void enableOrderAlertSoundWithTest()}
              >
                {isKo ? '알림음 허용' : 'Enable chime'}
              </button>
            </div>
          </div>
        )}
        
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Find + tools toolbar */}
          <div className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            {/* Row 1 — find */}
            <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-3 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={T.searchPlaceholder}
                  className="h-9 w-full rounded-md border border-gray-300 bg-white pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-200"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="h-9 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-200"
                >
                  <option value="">{T.statusAll}</option>
                  <option value="pending">{T.pending}</option>
                  <option value="paid">{T.paid}</option>
                  <option value="approved">{T.approved}</option>
                  <option value="processing">{T.processing}</option>
                  <option value="shipped">{T.shipped}</option>
                  <option value="ready_for_collection">{T.readyForCollection}</option>
                  <option value="collected">{T.collected}</option>
                  <option value="delivered">{T.delivered}</option>
                  <option value="cancelled">{T.cancelled}</option>
                </select>
                <button
                  type="button"
                  onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium ${
                    showAdvancedFilters
                      ? 'border-gray-900 bg-gray-900 text-white'
                      : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  <Filter size={15} />
                  Filters
                </button>
                <button
                  type="button"
                  onClick={() => setSortDesc(!sortDesc)}
                  title={sortDesc ? 'Newest first' : 'Oldest first'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 hover:bg-gray-50"
                >
                  <ArrowUpDown size={15} />
                  {sortDesc ? 'Newest' : 'Oldest'}
                </button>
              </div>
            </div>

            {/* Row 2 — sync / export / label print */}
            <div className="flex flex-col gap-3 bg-gray-50/80 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void runOrdersRefresh()}
                  disabled={refreshBusy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 hover:bg-white disabled:opacity-60"
                  title="Pull cloud ledger, then reload local cache"
                >
                  <RefreshCcw size={15} className={refreshBusy ? 'animate-spin' : ''} />
                  {refreshBusy ? 'Refreshing…' : 'Refresh'}
                </button>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 hover:bg-gray-50"
                >
                  <Download size={15} />
                  CSV
                </button>
                {refreshNotice ? (
                  <p
                    className={`max-w-xl text-xs leading-snug ${
                      /failed|error|could not/i.test(refreshNotice)
                        ? 'text-red-700'
                        : 'text-gray-600'
                    }`}
                    role="status"
                  >
                    {refreshNotice}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-white p-1.5">
                <span className="hidden px-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 sm:inline">
                  Labels
                </span>
                <label className="inline-flex items-center gap-1.5 px-1 text-xs text-gray-600">
                  <span className="hidden sm:inline">Slot</span>
                  <select
                    value={shippingLabelSlot}
                    onChange={(e) => setShippingLabelSlot(e.target.value as AdminShippingLabelSlot)}
                    className="h-8 rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-gray-200"
                    title="Avery L7169 sheet position"
                    aria-label="Avery label sheet slot"
                  >
                    {LABEL_SLOT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="inline-flex items-center gap-1.5 px-1 text-xs text-gray-600">
                  <span className="hidden sm:inline">Orient</span>
                  <select
                    value={shippingLabelOrientation}
                    onChange={(e) =>
                      setShippingLabelOrientation(e.target.value as ShippingLabelOrientation)
                    }
                    className="h-8 rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-gray-200"
                    title="Portrait or landscape for row Print"
                    aria-label="Shipping label orientation"
                  >
                    {LABEL_ORIENTATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="relative" ref={labelsMenuRef}>
                  <button
                    type="button"
                    onClick={() => setLabelsMenuOpen((v) => !v)}
                    disabled={batchLabelBusy}
                    aria-expanded={labelsMenuOpen}
                    aria-haspopup="menu"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-gray-900 px-3 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                  >
                    {batchLabelBusy ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
                    Print
                    <ChevronDown
                      size={13}
                      className={`transition-transform ${labelsMenuOpen ? 'rotate-180' : ''}`}
                      aria-hidden
                    />
                  </button>
                  {labelsMenuOpen ? (
                    <div
                      role="menu"
                      className="absolute right-0 z-30 mt-1 w-64 rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setLabelsMenuOpen(false)
                          bulkPrint()
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50"
                      >
                        <Printer size={14} className="text-gray-500" />
                        {T.printSlips}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={batchLabelBusy}
                        onClick={() => {
                          setLabelsMenuOpen(false)
                          bulkPrintShippingLabels()
                        }}
                        title="Avery L7169 A4 — 4 labels per sheet (selected orders)"
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                      >
                        <Printer size={14} />
                        {T.printLabels4up}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={batchLabelBusy}
                        onClick={() => {
                          setLabelsMenuOpen(false)
                          printPostOfficeCutoffBatch()
                        }}
                        title="Yesterday 10:00 → today 08:00 Australia/Brisbane — daily post-office batch"
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                      >
                        <Truck size={14} />
                        {T.printCutoffBatch}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Advanced Filters */}
            {showAdvancedFilters && (
              <div className="border-t border-gray-100 px-4 pb-4 pt-3">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{T.dateFrom}</label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{T.dateTo}</label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{T.minTotal}</label>
                  <input
                    type="number"
                    value={minTotal}
                    onChange={(e) => setMinTotal(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{T.maxTotal}</label>
                  <input
                    type="number"
                    value={maxTotal}
                    onChange={(e) => setMaxTotal(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{T.allShipping}</label>
                  <select
                    value={shippingFilter}
                    onChange={(e) => setShippingFilter(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">{T.allShipping}</option>
                    <option value="free-delivery">{T.freeDelivery}</option>
                    <option value="standard-letter">{T.standardLetter}</option>
                    <option value="tracked-letter">{T.trackedLetter}</option>
                    <option value="express-post">{T.expressPost}</option>
                    <option value="parcel-post">{T.parcelPost}</option>
                    <option value="local-pickup">{T.localPickup}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{T.allPayments}</label>
                  <select
                    value={paymentFilter}
                    onChange={(e) => setPaymentFilter(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">{T.allPayments}</option>
                    <option value="card">{T.card}</option>
                    <option value="paypal">{T.paypal}</option>
                    <option value="bank">{T.bank}</option>
                    <option value="cash">{T.cash}</option>
                    <option value="stripe">Stripe</option>
                    <option value="marketplace">Marketplace (Etsy, …)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Platform</label>
                  <select
                    value={platformFilter}
                    onChange={(e) => setPlatformFilter(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">All platforms</option>
                    {(Object.keys(ORDER_PLATFORM_LABEL) as OrderPlatformSource[]).map((k) => (
                      <option key={k} value={k}>
                        {ORDER_PLATFORM_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">VIP Grade</label>
                  <select
                    value={vipFilter}
                    onChange={(e) => setVipFilter(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">All</option>
                    <option value="with">With VIP</option>
                    <option value="without">Without VIP</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Promo Code</label>
                  <select
                    value={promoFilter}
                    onChange={(e) => setPromoFilter(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">All</option>
                    <option value="with">With Promo</option>
                    <option value="without">Without Promo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Pre-order</label>
                  <select
                    value={preorderFilter}
                    onChange={(e) => setPreorderFilter(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">All</option>
                    <option value="with">Pre-order orders</option>
                    <option value="without">No pre-order</option>
                  </select>
                </div>
                <div className="md:col-span-2 lg:col-span-4">
                  <button
                    onClick={clearFilters}
                    className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
                  >
                    {T.clear}
                  </button>
                </div>
                </div>
              </div>
            )}

            {/* Bulk Actions */}
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 bg-white px-4 py-3">
                <span className="text-sm font-medium text-gray-700">{isKo ? `${selectedIds.length}개 선택됨` : `${selectedIds.length} selected`}</span>
                <button
                  type="button"
                  onClick={bulkPrintShippingLabels}
                  disabled={batchLabelBusy}
                  className="px-3 py-1 bg-red-50 text-red-800 rounded hover:bg-red-100 text-sm disabled:opacity-50"
                >
                  {batchLabelBusy ? 'Preparing…' : T.printLabels4up}
                </button>
                <button
                  onClick={() => bulkStatusChange('processing')}
                  disabled={!canWriteOrders}
                  className="px-3 py-1 bg-purple-50 text-purple-700 rounded hover:bg-purple-100 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {T.setProcessing}
                </button>
                <button
                  onClick={() => bulkStatusChange('shipped')}
                  disabled={!canWriteOrders}
                  className="px-3 py-1 bg-green-50 text-green-700 rounded hover:bg-green-100 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {T.setShipped}
                </button>
                <button
                  onClick={() => bulkStatusChange('cancelled')}
                  disabled={!canWriteOrders}
                  className="px-3 py-1 bg-red-50 text-red-700 rounded hover:bg-red-100 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {T.cancel}
                </button>
                <button
                  onClick={bulkDelete}
                  disabled={!canWriteOrders}
                  className="px-3 py-1 bg-red-600 text-white rounded hover:bg-red-700 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {T.bulkDelete}
                </button>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-2"><input type="checkbox" checked={selectAll} onChange={e => toggleAll(e.target.checked)} /></th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200">{T.table.order}</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200">{T.table.customer}</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200">{T.table.items}</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200 max-w-[14rem]">
                      {T.table.personalization}
                    </th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200">{T.table.actions}</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200">{T.table.total}</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200">{T.table.payment}</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200">{T.table.status}</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider border-r border-gray-200">Email</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-800 uppercase tracking-wider">{T.table.shippingLabel}</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {paginated.map((order) => {
                    const plat = orderPlatformBadge(order)
                    const pers = summarizeOrderPersonalization(order)
                    const shipBadge = getShippingFulfillmentBadge(order)
                    const carrierRec = getShippingCarrierRecommendation(order)
                    const orderIsPreorder =
                      order.hasPreorderItems === true ||
                      (Array.isArray(order.items) &&
                        order.items.some((it) => it?.salesModeAtOrder === 'preorder'))
                    return (
                    <tr key={order.id} className="hover:bg-gray-50">
                      <td className="px-3 py-2 text-sm border-r border-gray-100"><input type="checkbox" checked={!!selected[order.id]} onChange={e => toggleOne(order.id, e.target.checked)} /></td>
                      <td className="px-3 py-2 text-sm border-r border-gray-100">
                        {(() => {
                          const platformShort: Record<string, string> = {
                            website: 'W',
                            etsy: 'E',
                            ebay: 'Eb',
                            amazon: 'Am',
                            manual: 'M',
                          }
                          const shipShort: Record<string, string> = {
                            untracked: 'Untrk',
                            tracking_required: 'Need trk',
                            tracking_added: 'Tracked',
                            click_collect: 'C&C',
                            notified: 'Sent',
                          }
                          const carrierShort: Record<string, string> = {
                            pickup: 'C&C',
                            auspost_untracked: 'AP letter',
                            auspost_letter_tracked: 'AP trk L',
                            auspost_po_box: 'AP PO Box',
                            auspost_remote: 'AP parcel',
                            auspost_express: 'AP Express',
                            transdirect_metro: 'TD',
                            auspost_parcel: 'AP parcel',
                          }
                          const packShort =
                            carrierRec.packaging?.preset.kind === 'envelope'
                              ? carrierRec.packaging.preset.id === 'envelope-160x240'
                                ? 'Env S'
                                : 'Env L'
                              : carrierRec.packaging?.preset.id === 'box-310x220x75'
                                ? 'Box L'
                                : carrierRec.packaging
                                  ? 'Box S'
                                  : ''
                          const pKey = String(order.platformSource || 'website')
                          const pShort = platformShort[pKey] || plat.text.replace(/[\[\]]/g, '').slice(0, 2)
                          const sShort = shipShort[shipBadge.key] || shipBadge.label
                          const cShort = carrierShort[carrierRec.key] || carrierRec.label
                          const created = new Date(order.createdAtIso)
                          const shortWhen = Number.isNaN(created.getTime())
                            ? ''
                            : created.toLocaleString('en-AU', {
                                day: 'numeric',
                                month: 'short',
                                hour: 'numeric',
                                minute: '2-digit',
                              })
                          const fullWhen = Number.isNaN(created.getTime())
                            ? ''
                            : created.toLocaleString('en-AU')
                          return (
                            <>
                              <div className="mb-0.5 flex flex-nowrap items-center gap-1 overflow-hidden">
                                <span className={`${plat.className} shrink-0 !px-1`} title={plat.text}>
                                  {pShort}
                                </span>
                                <span
                                  className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${shipBadge.className}`}
                                  title={order.shippingOptionName || shipBadge.label}
                                >
                                  {sShort}
                                </span>
                                {carrierRec.key !== 'pickup' ? (
                                  <span
                                    className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${carrierRec.className}`}
                                    title={carrierRec.reason}
                                  >
                                    {cShort}
                                    {packShort ? ` · ${packShort}` : ''}
                                  </span>
                                ) : null}
                                {orderIsPreorder ? (
                                  <span
                                    className="inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900"
                                    title={
                                      (order.items || [])
                                        .filter((it) => it?.salesModeAtOrder === 'preorder')
                                        .map((it) =>
                                          it.preorderShipsFrom
                                            ? `${it.name} · ships from ${it.preorderShipsFrom}`
                                            : it.name
                                        )
                                        .join('\n') || 'Pre-order'
                                    }
                                  >
                                    PRE
                                  </span>
                                ) : null}
                              </div>
                              <div
                                className="truncate font-medium text-gray-900"
                                title={fullWhen ? `${order.id} · ${fullWhen}` : order.id}
                              >
                                {order.id}
                                {shortWhen ? (
                                  <span className="font-normal text-gray-500"> · {shortWhen}</span>
                                ) : null}
                              </div>
                            </>
                          )
                        })()}
                      </td>
                      <td
                        className="px-3 py-2 text-sm border-r border-gray-100"
                        title={[order.customer.email, order.customer.phone].filter(Boolean).join(' · ') || undefined}
                      >
                        <div className="font-medium text-gray-900 truncate">{order.customer.name}</div>
                      </td>
                      <td className="px-3 py-2 text-sm border-r border-gray-100">
                        {(() => {
                          const items = order.items || []
                          const first = items[0]
                          const extra = Math.max(0, items.length - 1)
                          const fullTitle = items
                            .map((it) => {
                              const qty = it.quantity > 1 ? ` ×${it.quantity}` : ''
                              const pre =
                                it.salesModeAtOrder === 'preorder'
                                  ? it.preorderShipsFrom
                                    ? ` (Pre-order · ships from ${it.preorderShipsFrom})`
                                    : ' (Pre-order)'
                                  : ''
                              return `${it.name}${qty}${pre}`
                            })
                            .join('\n')
                          if (!first) {
                            return <span className="text-gray-400">—</span>
                          }
                          return (
                            <div className="truncate" title={fullTitle || undefined}>
                              {first.name}
                              {first.quantity > 1 ? ` ×${first.quantity}` : ''}
                              {extra > 0 ? (
                                <span className="text-gray-500"> · +{extra} more</span>
                              ) : null}
                            </div>
                          )
                        })()}
                      </td>
                      <td
                        className="px-3 py-2 text-sm border-r border-gray-100 max-w-[14rem] align-middle"
                        title={pers === '—' ? undefined : pers}
                      >
                        <p className="text-xs text-gray-800 line-clamp-1 break-words">{pers}</p>
                      </td>
                      <td className="px-3 py-2 text-sm border-r border-gray-100">
                        <div className="flex items-center gap-1">
                          <Link
                            href={`/admin/orders/${order.id}`}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs"
                          >
                            <Home size={12} /> View
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              if (!canWriteOrders) {
                                denyOrderWrite()
                                return
                              }
                              setEditingOrder(order.id)
                            }}
                            disabled={!canWriteOrders}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-purple-50 text-purple-700 hover:bg-purple-100 text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <Edit size={12} /> Edit
                          </button>
                          <div className="relative" data-row-actions={order.id}>
                            <button
                              type="button"
                              onClick={() =>
                                setRowActionsMenuId((id) => (id === order.id ? null : order.id))
                              }
                              aria-expanded={rowActionsMenuId === order.id}
                              aria-haspopup="menu"
                              title="More actions"
                              className="inline-flex items-center justify-center w-7 h-7 rounded border border-gray-300 text-gray-600 hover:bg-gray-50"
                            >
                              <MoreHorizontal size={14} />
                            </button>
                            {rowActionsMenuId === order.id ? (
                              <div
                                role="menu"
                                className="absolute right-0 z-20 mt-1 w-44 rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setRowActionsMenuId(null)
                                    setShowHistory(order.id)
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-800 hover:bg-gray-50"
                                >
                                  <History size={12} /> {T.orderHistory}
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setRowActionsMenuId(null)
                                    setShowNotes(order.id)
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-800 hover:bg-gray-50"
                                >
                                  <FileText size={12} /> {T.adminNotes}
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-sm border-r border-gray-100">
                        <div className="font-semibold text-gray-900">${order.total.toFixed(2)}</div>
                      </td>
                      <td className="px-3 py-2 text-sm border-r border-gray-100">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            paymentMethodColors[String(order.paymentMethod || '').toLowerCase()] || 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {getPaymentMethodLabel(order)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-sm border-r border-gray-100">
                        <div className="space-y-1" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={order.status}
                            onChange={(e) => {
                              void applyStatusChange(order.id, e.target.value as OrderStatus)
                            }}
                            className="w-full text-xs border border-gray-300 rounded-md px-2 py-1 bg-white text-gray-900"
                            aria-label="Order status"
                          >
                            <option value="pending">{T.pending}</option>
                            <option value="paid">{T.paid}</option>
                            <option value="approved">{T.approved}</option>
                            <option value="processing">{T.processing}</option>
                            <option value="shipped">{T.shipped}</option>
                            <option value="ready_for_collection">{T.readyForCollection}</option>
                            <option value="collected">{T.collected}</option>
                            <option value="delivered">{T.delivered}</option>
                            <option value="cancelled">{T.cancelled}</option>
                          </select>
                          {String(order.paymentMethod || '').toLowerCase() === 'bank' && order.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(T.confirmMarkPaid)) {
                                  void applyStatusChange(order.id, 'paid')
                                }
                              }}
                              className="block w-full text-xs px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              {T.markPaid}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-sm border-r border-gray-100">
                        {order.emailConfirmation ? (
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${
                              order.emailConfirmation.status === 'sent' || order.emailConfirmation.status === 'delivered' ? 'bg-green-500' :
                              order.emailConfirmation.status === 'failed' ? 'bg-red-500' : 'bg-gray-400'
                            }`}></span>
                            <span className="text-xs capitalize">{order.emailConfirmation.status}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">Not sent</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-sm align-middle">
                        <button
                          type="button"
                          disabled={!!shippingLabelBusyId}
                          title={`Print Avery L7169 (${LABEL_SLOT_OPTIONS.find((o) => o.value === shippingLabelSlot)?.label || shippingLabelSlot}, ${shippingLabelOrientation})`}
                          onClick={(e) => {
                            e.stopPropagation()
                            void (async () => {
                              setShippingLabelBusyId(order.id)
                              try {
                                const r = await openInternalShippingLabelPdf(order.id, {
                                  slot: shippingLabelSlot,
                                  orientation: shippingLabelOrientation,
                                  onOrderMerged: (o) => mergeOrdersFromServer([o]),
                                })
                                if (!r.ok) window.alert(r.error || 'Failed to open label')
                              } finally {
                                setShippingLabelBusyId(null)
                              }
                            })()
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-300 text-xs text-gray-800 bg-white hover:bg-gray-50 whitespace-nowrap disabled:opacity-50"
                        >
                          {shippingLabelBusyId === order.id ? (
                            <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                          ) : (
                            <Printer className="w-3.5 h-3.5 shrink-0" />
                          )}
                          Print
                        </button>
                      </td>
                    </tr>
                    )
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={11} className="px-6 py-12 text-center text-gray-500">
                        <div className="flex items-center justify-center gap-2">
                          <Clock size={18} /> {T.noOrders}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 px-6 py-4 border-t bg-gray-50">
              <div className="text-sm text-gray-600">
                {filtered.length === 0
                  ? 'No orders to display'
                  : `Showing ${(currentPage - 1) * pageSize + 1}-${Math.min(filtered.length, currentPage * pageSize)} of ${filtered.length}`}
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">Rows</span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(parseInt(e.target.value))}
                    className="border border-gray-300 rounded-lg px-2 py-1 text-sm"
                  >
                    {[10, 25, 50, 100].map(size => (
                      <option key={size} value={size}>{size}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                    className="px-3 py-1 rounded-lg border border-gray-300 text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-white"
                  >
                    Prev
                  </button>
                  <div className="text-sm font-medium text-gray-700">
                    {currentPage} / {totalPages}
                  </div>
                  <button
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages || filtered.length === 0}
                    className="px-3 py-1 rounded-lg border border-gray-300 text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-white"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Edit Order Modal */}
        {editingOrder && currentOrder && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                <h2 className="text-2xl font-semibold text-gray-900">{T.editOrder} - {currentOrder.id}</h2>
                <button
                  onClick={() => setEditingOrder(null)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6">
                <OrderEditForm order={currentOrder} onSave={(data) => handleSaveOrder(currentOrder.id, data)} onCancel={() => setEditingOrder(null)} T={T} />
              </div>
            </div>
          </div>
        )}

        {/* Order History Modal */}
        {showHistory && historyOrder && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                <h2 className="text-2xl font-semibold text-gray-900">{T.orderHistory} - {historyOrder.id}</h2>
                <button
                  onClick={() => setShowHistory(null)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6">
                <OrderHistoryView order={historyOrder} T={T} />
              </div>
            </div>
          </div>
        )}

        {/* Admin Notes Modal */}
        {showNotes && notesOrder && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                <h2 className="text-2xl font-semibold text-gray-900">{T.adminNotes} - {notesOrder.id}</h2>
                <button
                  onClick={() => setShowNotes(null)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6">
                <AdminNotesView 
                  order={notesOrder} 
                  newNote={newNote}
                  onNewNoteChange={setNewNote}
                  onAddNote={() => handleAddNote(notesOrder.id)}
                  onDeleteNote={(noteId) => {
                    deleteOrderNote(notesOrder.id, noteId, performedBy)
                    persistAfterLocalEdit(notesOrder.id)
                  }}
                  T={T}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminRoute>
  )
}

type OrderEditItem = {
  productId: string
  name: string
  price: number
  quantity: number
  image: string
  customizations: OrderRecord['items'][number]['customizations']
  buyerPersonalization?: OrderRecord['items'][number]['buyerPersonalization']
  baseUnitPrice?: OrderRecord['items'][number]['baseUnitPrice']
  customizationSurchargePerUnit?: OrderRecord['items'][number]['customizationSurchargePerUnit']
}

// Order Edit Form Component
function OrderEditForm({ order, onSave, onCancel, T }: { order: any, onSave: (data: any) => void, onCancel: () => void, T: any }) {
  const [customer, setCustomer] = useState(order.customer)
  const [address, setAddress] = useState(order.address)
  const [platformSource, setPlatformSource] = useState<OrderPlatformSource>(
    (ORDER_PLATFORM_SOURCES.includes(order.platformSource) ? order.platformSource : 'website') as OrderPlatformSource
  )
  const [items, setItems] = useState<OrderEditItem[]>(() =>
    (order.items || []).map((it: OrderRecord['items'][number]) => ({
      productId: it.productId || 'manual-ship-label',
      name: it.name || '',
      price: Number(it.price) || 0,
      quantity: Math.max(1, Math.floor(Number(it.quantity) || 1)),
      image: it.image || '',
      customizations: it.customizations || {},
      buyerPersonalization: it.buyerPersonalization,
      baseUnitPrice: it.baseUnitPrice,
      customizationSurchargePerUnit: it.customizationSurchargePerUnit,
    }))
  )
  const [discounts, setDiscounts] = useState({
    vipDiscount: order.vipDiscount || 0,
    promoDiscount: order.promoDiscount || 0,
    promoCode: order.promoCode || ''
  })
  const [shipping, setShipping] = useState({
    shippingOptionId: order.shippingOptionId,
    shippingOptionName: order.shippingOptionName || ''
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanedItems = items
      .map((it) => ({
        ...it,
        name: String(it.name || '').trim(),
        price: Math.max(0, Math.round((Number(it.price) || 0) * 100) / 100),
        quantity: Math.max(1, Math.min(999, Math.floor(Number(it.quantity) || 1))),
      }))
      .filter((it) => it.name.length > 0)
    onSave({ customer, address, platformSource, items: cleanedItems, discounts, shipping })
  }

  const updateItem = (index: number, patch: Partial<(typeof items)[number]>) => {
    setItems((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  const addBlankItem = () => {
    setItems((prev) => [
      ...prev,
      {
        productId: 'manual-ship-label',
        name: '',
        price: 0,
        quantity: 1,
        image: '',
        customizations: {},
      },
    ])
  }

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-4">Sales platform</h3>
        <select
          value={platformSource}
          onChange={(e) => setPlatformSource(e.target.value as OrderPlatformSource)}
          className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg"
        >
          {ORDER_PLATFORM_SOURCES.map((id) => (
            <option key={id} value={id}>
              {ORDER_PLATFORM_LABEL[id]}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-gray-500">Website, Etsy, eBay, or Amazon — shown as the Orders list badge.</p>
      </div>

      <div>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="text-lg font-semibold">Order items / sold contents</h3>
          <button
            type="button"
            onClick={addBlankItem}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            Add line
          </button>
        </div>
        {items.length === 0 ? (
          <p className="mb-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            No line items. Add a description for marketplace / Quick ship sales, or leave empty for address-only rows.
          </p>
        ) : null}
        <div className="space-y-3">
          {items.map((it, index) => (
            <div key={`${it.productId}-${index}`} className="grid grid-cols-12 gap-2 rounded-lg border border-gray-200 p-3">
              <div className="col-span-12 sm:col-span-6">
                <label className="block text-xs font-medium text-gray-600 mb-1">Description</label>
                <input
                  type="text"
                  value={it.name}
                  onChange={(e) => updateItem(index, { name: e.target.value })}
                  placeholder="Sold item name"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="col-span-4 sm:col-span-2">
                <label className="block text-xs font-medium text-gray-600 mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={it.quantity}
                  onChange={(e) => updateItem(index, { quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="col-span-5 sm:col-span-3">
                <label className="block text-xs font-medium text-gray-600 mb-1">Unit price</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={it.price}
                  onChange={(e) => updateItem(index, { price: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="col-span-3 sm:col-span-1 flex items-end">
                <button
                  type="button"
                  onClick={() => removeItem(index)}
                  className="w-full rounded-lg border border-gray-300 px-2 py-2 text-xs text-red-600 hover:bg-red-50"
                  aria-label="Remove line"
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold mb-4">Customer Information</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
            <input
              type="text"
              value={customer.name}
              onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input
              type="email"
              value={customer.email}
              onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <input
              type="tel"
              value={customer.phone}
              onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold mb-4">Shipping Address</h3>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Street Address</label>
            <input
              type="text"
              value={address.streetAddress}
              onChange={(e) => setAddress({ ...address, streetAddress: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Suburb</label>
            <input
              type="text"
              value={address.suburb}
              onChange={(e) => setAddress({ ...address, suburb: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">State</label>
            <input
              type="text"
              value={address.state}
              onChange={(e) => setAddress({ ...address, state: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Postcode</label>
            <input
              type="text"
              value={address.postcode}
              onChange={(e) => setAddress({ ...address, postcode: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold mb-4">Discounts</h3>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">VIP Discount</label>
            <input
              type="number"
              step="0.01"
              value={discounts.vipDiscount}
              onChange={(e) => setDiscounts({ ...discounts, vipDiscount: parseFloat(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Promo Discount</label>
            <input
              type="number"
              step="0.01"
              value={discounts.promoDiscount}
              onChange={(e) => setDiscounts({ ...discounts, promoDiscount: parseFloat(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Promo Code</label>
            <input
              type="text"
              value={discounts.promoCode}
              onChange={(e) => setDiscounts({ ...discounts, promoCode: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold mb-4">Shipping</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Shipping Option ID</label>
            <input
              type="text"
              value={shipping.shippingOptionId}
              onChange={(e) => setShipping({ ...shipping, shippingOptionId: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Shipping Option Name</label>
            <input
              type="text"
              value={shipping.shippingOptionName}
              onChange={(e) => setShipping({ ...shipping, shippingOptionName: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
        >
          {T.cancel}
        </button>
        <button
          type="submit"
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          {T.save}
        </button>
      </div>
    </form>
  )
}

// Order History View Component
function OrderHistoryView({ order, T }: { order: any, T: any }) {
  const auditLog = order.auditLog || []
  
  return (
    <div className="space-y-4">
      {auditLog.length === 0 ? (
        <p className="text-gray-500 text-center py-8">No history available</p>
      ) : (
        <div className="space-y-3">
          {auditLog.map((entry: any) => (
            <div key={entry.id} className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <div className="font-semibold text-gray-900">{entry.action.replace(/_/g, ' ')}</div>
                  <div className="text-sm text-gray-500">{new Date(entry.timestamp).toLocaleString()}</div>
                </div>
                <div className="text-sm text-gray-600">By: {entry.performedBy}</div>
              </div>
              {entry.description && (
                <div className="text-sm text-gray-700 mt-2">{entry.description}</div>
              )}
              {entry.changes && entry.changes.length > 0 && (
                <div className="mt-3 space-y-1">
                  {entry.changes.map((change: any, idx: number) => (
                    <div key={idx} className="text-sm bg-gray-50 p-2 rounded">
                      <span className="font-medium">{change.field}:</span>{' '}
                      <span className="text-red-600">{String(change.oldValue)}</span> →{' '}
                      <span className="text-green-600">{String(change.newValue)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// Admin Notes View Component
function AdminNotesView({ order, newNote, onNewNoteChange, onAddNote, onDeleteNote, T }: { order: any, newNote: string, onNewNoteChange: (value: string) => void, onAddNote: () => void, onDeleteNote: (noteId: string) => void, T: any }) {
  const notes = order.adminNotes || []
  
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{T.addNote}</label>
        <div className="flex gap-2">
          <textarea
            value={newNote}
            onChange={(e) => onNewNoteChange(e.target.value)}
            placeholder={T.notePlaceholder}
            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg"
            rows={3}
          />
          <button
            onClick={onAddNote}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
      
      <div className="space-y-3">
        {notes.length === 0 ? (
          <p className="text-gray-500 text-center py-8">No notes yet</p>
        ) : (
          notes.map((note: any) => (
            <div key={note.id} className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <div className="text-sm text-gray-500">
                    {new Date(note.createdAt).toLocaleString()} by {note.createdBy}
                  </div>
                  {note.updatedAt && (
                    <div className="text-xs text-gray-400">
                      Updated: {new Date(note.updatedAt).toLocaleString()} by {note.updatedBy}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => onDeleteNote(note.id)}
                  className="text-red-600 hover:text-red-800"
                >
                  <Trash size={16} />
                </button>
              </div>
              <div className="text-gray-700 whitespace-pre-wrap">{note.content}</div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
