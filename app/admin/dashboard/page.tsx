'use client'

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { 
  BarChart3, 
  Users, 
  Package, 
  ShoppingCart, 
  Settings, 
  FileText, 
  Image, 
  LogOut,
  TrendingUp,
  Eye,
  Star,
  AlertCircle,
  Home,
  DollarSign,
  MessageSquare,
  MessageCircle,
  Mail,
  FileCheck,
  X,
  Calculator,
  Receipt,
  BookOpen,
  Building2,
  Plug,
  Printer,
  Loader2,
  ExternalLink,
  RefreshCw,
  Shield,
  HeartHandshake,
  Bot,
} from 'lucide-react'

import { useStore } from '@/lib/store'
import AdminCollapsibleSection from '@/components/admin/AdminCollapsibleSection'
import type { OrderRecord, OrderStatus } from '@/lib/store'
import { orderPlatformBadge, summarizeOrderPersonalization } from '@/lib/adminOrderListUtils'
import { orderCanMarkDelivered } from '@/lib/orders/fulfillmentCompleteEligibility'
import { isOrderClickAndCollect } from '@/lib/shipping/shippingSnapshot'
import { logAdminActivity } from '@/lib/logAdminActivity'
import { formatCurrency } from '@/lib/formatUtils'
import { useAdminAuth } from '@/lib/adminAuth'
import { useAdminActivityLog } from '@/lib/adminActivityLog'
import {
  DASHBOARD_RECENT_ACTIVITY_LIMIT,
  getDashboardImportantActivities,
} from '@/lib/adminDashboardRecentActivities'
import {
  buildSelpicAAdminSsoUrl,
  buildSelpicAStaffLoginUrl,
  canSeeSelpicAQuickAction,
  canUseSelpicAAdminAccess,
  getAccountingAppBaseUrl,
  isSelpicAAccountingManager,
  isSelpicAPayrollOnlyAdmin,
} from '@/lib/admin/selpicAAccess'
import { adminHasAdminSettingsPageAccess, adminHasPermissionStrict } from '@/lib/adminPermissionCheck'
import { useUserAuth } from '@/lib/userAuth'
import AdminRoute from '@/components/AdminRoute'
import AdminOrderNotification from '@/components/AdminOrderNotification'
import { useTranslation } from '@/lib/useTranslation'
import { importLogAdminActivity } from '@/lib/loadLogAdminActivity'
import AdminInboundAlertBanner from '@/components/AdminInboundAlertBanner'
import { useAdminInboundStore } from '@/lib/adminInboundStore'
import { useSalesGoals } from '@/lib/salesGoals'
import { openInternalShippingLabelPdf } from '@/lib/admin/shippingLabelClient'
import {
  formatEtsySyncSuccessMessage,
  runEtsyOrderSync,
  startEtsyOAuth,
} from '@/lib/admin/etsyAdminUi'
import { useEtsyOAuthReturn } from '@/components/admin/useEtsyOAuthReturn'

const DASH_STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  paid: 'bg-blue-100 text-blue-800',
  approved: 'bg-cyan-100 text-cyan-900',
  processing: 'bg-purple-100 text-purple-800',
  shipped: 'bg-green-100 text-green-800',
  ready_for_collection: 'bg-sky-100 text-sky-800',
  collected: 'bg-teal-100 text-teal-800',
  delivered: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-800',
}

const DASHBOARD_COLLAPSED_ORDER_COUNT = 8
const DASHBOARD_EXPANDED_ORDER_COUNT = 25

export default function AdminDashboard() {
  const [showSELPICAModal, setShowSELPICAModal] = useState(false)
  const [dashboardOrderDetailId, setDashboardOrderDetailId] = useState<string | null>(null)
  const [ordersExpanded, setOrdersExpanded] = useState(false)
  const [shippingLabelBusyId, setShippingLabelBusyId] = useState<string | null>(null)
  const [etsyBanner, setEtsyBanner] = useState<string | null>(null)
  const [etsyConn, setEtsyConn] = useState<{ connected: boolean; shopName?: string | null; shopId?: string } | null>(
    null
  )
  const [etsySyncBusy, setEtsySyncBusy] = useState(false)
  const [permissionUpdateKey, setPermissionUpdateKey] = useState(0)

  const { adminUser, logout } = useAdminAuth()
  const activityLogs = useAdminActivityLog((s) => s.logs)

  useEffect(() => {
    void importLogAdminActivity().then((mod) => {
      if (mod) void mod.pullAdminActivityLogsFromServer()
    })
  }, [])
  const {
    products,
    orders,
    currency,
    autoRefreshInterval,
    _hasHydrated,
    refreshProducts,
    refreshOrdersFromStorage,
    mergeOrdersFromServer,
    updateOrderStatus,
  } = useStore()
  const { users } = useUserAuth()
  const inboundSummary = useAdminInboundStore((s) => s.summary)
  const inboundCount = (
    key: 'contact' | 'bespoke' | 'newsletter' | 'community' | 'orders' | 'fundraising' | 'fundraising_outreach'
  ) => inboundSummary.items.find((i) => i.key === key)?.count ?? 0
  const { notifications, getUnreadCount, markNotificationAsRead, markAllNotificationsAsRead } = useSalesGoals()
  const router = useRouter()
  const { t } = useTranslation()
  const accountingBaseUrl = getAccountingAppBaseUrl()
  
  const salesUnreadCount = getUnreadCount()
  const totalUnreadCount = inboundSummary.totalCount + salesUnreadCount

  // 스토어 복원 후·대시보드 진입 시 상품·주문 동기화 (고객 주문이 통계에 반영되도록)
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (_hasHydrated) {
      refreshProducts()
      refreshOrdersFromStorage()
    }
  }, [_hasHydrated, refreshProducts, refreshOrdersFromStorage])

  // 다른 탭/페이지에서 상품·주문 변경 시 대시보드 통계 갱신 (고객 주문 반영)
  useEffect(() => {
    const handleProductsUpdate = () => { refreshProducts() }
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'selpic-store') {
        refreshProducts()
        refreshOrdersFromStorage()
      }
    }
    const handleOrdersUpdated = () => {
      refreshOrdersFromStorage()
    }
    window.addEventListener('products-store-updated', handleProductsUpdate)
    window.addEventListener('storage', handleStorage)
    window.addEventListener('selpic-store-orders-updated', handleOrdersUpdated)
    return () => {
      window.removeEventListener('products-store-updated', handleProductsUpdate)
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('selpic-store-orders-updated', handleOrdersUpdated)
    }
  }, [refreshProducts, refreshOrdersFromStorage])

  const syncOrdersFromSupabase = useCallback(async () => {
    try {
      const res = await fetch('/api/orders', { cache: 'no-store', credentials: 'same-origin' })
      if (!res.ok) return
      const data = await res.json()
      if (Array.isArray(data.orders) && data.orders.length > 0) {
        mergeOrdersFromServer(data.orders)
      }
    } catch {
      /* ledger unavailable */
    }
  }, [mergeOrdersFromServer])

  /** Same ledger merge as /admin/orders so bank-transfer counts include Supabase-backed orders. */
  useEffect(() => {
    if (typeof window === 'undefined' || !_hasHydrated) return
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
  }, [_hasHydrated, refreshOrdersFromStorage, syncOrdersFromSupabase, autoRefreshInterval])

  // 자동 새로고침 기능
  useEffect(() => {
    if (autoRefreshInterval <= 0) return

    const interval = setInterval(() => {
      // 데이터 새로고침 (Zustand store는 자동으로 업데이트되지만, 강제 리렌더링을 위해)
      console.log('🔄 Auto refreshing dashboard data...')
      setPermissionUpdateKey((prev) => prev + 1)
    }, autoRefreshInterval)

    return () => clearInterval(interval)
  }, [autoRefreshInterval])

  // 실시간 통계 계산 (useMemo로 최적화)
  const statsData = useMemo(() => {
    // 사용자 수 (createdAt이 있는 사용자만 카운트)
    const newUsersCount = users.filter(u => !!u.createdAt && !u.isDemo).length
    
    // 주문 수
    const ordersCount = orders.length
    
    // 최근 30일 주문 수
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
    const recentOrdersCount = orders.filter(order => {
      const orderDate = new Date(order.createdAtIso)
      return orderDate >= thirtyDaysAgo
    }).length
    
    // 총 매출 (취소된 주문 제외)
    const totalRevenue = orders
      .filter(order => order.status !== 'cancelled')
      .reduce((sum, order) => sum + (order.total || 0), 0)
    
    return {
      newUsersCount,
      ordersCount,
      recentOrdersCount,
      totalRevenue
    }
  }, [users, orders])

  const pendingBankOrders = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            String(o.paymentMethod || '').toLowerCase() === 'bank' &&
            String(o.status || '').toLowerCase() === 'pending'
        )
        .sort((a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime())
        .slice(0, 8),
    [orders]
  )

  const performedBy = adminUser?.username || 'admin'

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

  const applyDashboardStatusChange = useCallback(
    async (orderId: string, status: OrderStatus) => {
      const current = orders.find((o) => o.id === orderId)
      if (
        (status === 'ready_for_collection' || status === 'collected') &&
        current &&
        !isOrderClickAndCollect(current)
      ) {
        alert(`Order ${orderId}: Ready for collection / Collected are only for Click & Collect orders.`)
        return
      }
      if (status === 'delivered' && current && !orderCanMarkDelivered(current)) {
        alert(
          `Order ${orderId}: Delivered / Complete is only for delivery orders that are already Shipped. Tracked orders also need a tracking number.`
        )
        return
      }
      // Dispatch / completion emails are server-owned.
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
      updateOrderStatus(orderId, status, performedBy)
      try {
        await persistStatusToLedger(orderId, status)
      } catch (e) {
        void syncOrdersFromSupabase()
        alert(e instanceof Error ? e.message : 'Failed to save status')
      }
    },
    [orders, performedBy, persistStatusToLedger, syncOrdersFromSupabase, updateOrderStatus]
  )

  const dashboardRecentSlice = useMemo(
    () =>
      [...orders]
        .sort((a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime())
        .slice(0, DASHBOARD_EXPANDED_ORDER_COUNT),
    [orders]
  )

  const dashboardVisibleOrders = ordersExpanded
    ? dashboardRecentSlice
    : dashboardRecentSlice.slice(0, DASHBOARD_COLLAPSED_ORDER_COUNT)
  const hiddenDashboardOrderCount = Math.max(
    0,
    dashboardRecentSlice.length - DASHBOARD_COLLAPSED_ORDER_COUNT
  )

  const dashboardDetailOrder: OrderRecord | null = useMemo(
    () =>
      dashboardOrderDetailId
        ? orders.find((o) => o.id === dashboardOrderDetailId) ?? null
        : null,
    [orders, dashboardOrderDetailId]
  )

  // 시간대별 인사말
  const getGreeting = () => {
    const hour = new Date().getHours()
    if (hour < 12) return t('admin.dashboard.greeting.morning')
    if (hour < 18) return t('admin.dashboard.greeting.afternoon')
    return t('admin.dashboard.greeting.evening')
  }

  const greeting = adminUser ? `${getGreeting()}, ${adminUser.username}!` : t('admin.dashboard.greeting.default')

  const handleLogout = () => {
    logout()
    router.push('/admin/login')
  }


  const displayAdminName = adminUser?.username || t('admin.common.admin')

  const stats = [
    {
      title: t('admin.dashboard.stats.products'),
      value: _hasHydrated ? products.length : '—',
      icon: Package,
      color: 'bg-blue-500',
      change: _hasHydrated ? '+12%' : '...'
    },
    {
      title: t('admin.dashboard.stats.newUsers'),
      value: statsData.newUsersCount,
      icon: Users,
      color: 'bg-indigo-500',
      change: '+0%'
    },
    {
      title: t('admin.dashboard.stats.orders'),
      value: statsData.ordersCount,
      icon: ShoppingCart,
      color: 'bg-purple-500',
      change: statsData.recentOrdersCount > 0 ? `+${statsData.recentOrdersCount}` : '+0'
    },
    {
      title: 'Total Revenue',
      value: formatCurrency(statsData.totalRevenue, currency),
      icon: DollarSign,
      color: 'bg-green-500',
      change: statsData.recentOrdersCount > 0 ? `+${statsData.recentOrdersCount} orders` : 'No recent orders'
    }
  ]

  const hasPermission = useCallback(
    (permission: string): boolean => adminHasPermissionStrict(adminUser, permission),
    [adminUser]
  )

  const refreshEtsyStatus = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/integrations/etsy/status', { credentials: 'same-origin' })
      const d = await r.json()
      if (d && typeof d.connected === 'boolean') {
        setEtsyConn({ connected: d.connected, shopName: d.shopName, shopId: d.shopId })
      }
    } catch {
      setEtsyConn({ connected: false })
    }
  }, [])

  useEffect(() => {
    if (!adminUser || !hasPermission('orders:read')) return
    void refreshEtsyStatus()
  }, [adminUser, hasPermission, refreshEtsyStatus])

  useEtsyOAuthReturn({
    enabled: !!adminUser && hasPermission('orders:read'),
    onBanner: setEtsyBanner,
    afterConnected: async () => {
      await refreshEtsyStatus()
      await syncOrdersFromSupabase()
    },
  })

  // Helper function to check if admin is accounting manager
  const isAccountingManager = useCallback((): boolean => {
    return isSelpicAAccountingManager(adminUser)
  }, [adminUser])

  // Helper function to check if admin has payroll access only
  const hasPayrollAccessOnly = useCallback((): boolean => {
    return isSelpicAPayrollOnlyAdmin(adminUser)
  }, [adminUser])

  // Listen for permission changes and force re-render
  useEffect(() => {
    const handleAuthUpdate = () => {
      console.log('🔄 Dashboard: Admin auth updated, refreshing Quick Actions...')
      // Get latest admin user from store
      const latestAdminUser = useAdminAuth.getState().adminUser
      console.log('🔄 Latest admin user permissions:', latestAdminUser?.permissions)
      // Force re-render by updating key
      setPermissionUpdateKey(prev => prev + 1)
    }

    window.addEventListener('admin-auth-updated', handleAuthUpdate)
    return () => window.removeEventListener('admin-auth-updated', handleAuthUpdate)
  }, [])

  // Memoize quickActions to recalculate when adminUser or permissionUpdateKey changes
  const quickActions = useMemo(() => [
    {
      title: t('admin.dashboard.quickActions.users.title'),
      description: t('admin.dashboard.quickActions.users.description'),
      icon: Users,
      href: '/admin/users',
      color: 'bg-indigo-500',
      requiredPermission: 'users:read'
    },
    {
      title: t('admin.dashboard.quickActions.products.title'),
      description: t('admin.dashboard.quickActions.products.description'),
      icon: Package,
      href: '/admin/products',
      color: 'bg-blue-500',
      requiredPermission: 'products:read'
    },
    {
      title: t('admin.dashboard.quickActions.content.title'),
      description: t('admin.dashboard.quickActions.content.description'),
      icon: FileText,
      href: '/admin/content',
      color: 'bg-green-500',
      requiredPermission: 'content:read'
    },
    {
      title: t('admin.dashboard.quickActions.images.title'),
      description: t('admin.dashboard.quickActions.images.description'),
      icon: Image,
      href: '/admin/images',
      color: 'bg-purple-500',
      requiredPermission: 'images:read'
    },
    {
      title: t('admin.dashboard.quickActions.orders.title'),
      description: t('admin.dashboard.quickActions.orders.description'),
      icon: ShoppingCart,
      href: '/admin/orders',
      color: 'bg-orange-500',
      badge: inboundCount('orders') > 0 ? inboundCount('orders') : undefined,
      requiredPermission: 'orders:read'
    },
    {
      title: 'Integrations',
      description: 'Etsy OAuth and multi-channel order import',
      icon: Plug,
      href: '/admin/integrations',
      color: 'bg-rose-500',
      requiredPermission: 'integrations:read'
    },
    {
      title: t('admin.dashboard.quickActions.sales.title'),
      description: t('admin.dashboard.quickActions.sales.description'),
      icon: DollarSign,
      href: '/admin/sales-overview',
      color: 'bg-emerald-500',
      badge: salesUnreadCount > 0 ? salesUnreadCount : undefined,
      requiredPermission: 'analytics:read'
    },
    {
      title: 'Traffic & Conversion',
      description: 'Daily unique visitors vs orders (marketing)',
      icon: TrendingUp,
      href: '/admin/traffic',
      color: 'bg-indigo-500',
      requiredPermission: 'traffic:read'
    },
    {
      title: 'Customer Messages',
      description: 'View and manage customer inquiries',
      icon: MessageSquare,
      href: '/admin/messages',
      color: 'bg-pink-500',
      badge: inboundCount('contact') > 0 ? inboundCount('contact') : undefined,
      requiredPermission: 'messages:read'
    },
    {
      title: 'Bespoke Label Requests',
      description: 'Logo/image uploads & custom label submissions',
      icon: Image,
      href: '/admin/bespoke-requests',
      color: 'bg-indigo-500',
      badge: inboundCount('bespoke') > 0 ? inboundCount('bespoke') : undefined,
      requiredPermission: 'bespoke:read'
    },
    {
      title: 'Newsletter',
      description: 'Manage newsletter subscribers and send emails',
      icon: Mail,
      href: '/admin/newsletter',
      color: 'bg-cyan-500',
      badge: inboundCount('newsletter') > 0 ? inboundCount('newsletter') : undefined,
      requiredPermission: 'newsletter:read'
    },
    {
      title: 'Invoice & document sender',
      description: 'Tax invoices, quotes, receipts — email/PDF to customers',
      icon: FileCheck,
      href: '/admin/documents',
      color: 'bg-teal-500',
      requiredPermission: 'documents:read'
    },
    {
      title: 'Fundraising',
      description:
        inboundCount('fundraising') > 0
          ? `${inboundCount('fundraising')} item${inboundCount('fundraising') === 1 ? '' : 's'} need attention (applications and/or change requests) — open Partner Registry`
          : 'Community partners, grant tracker, change requests, and partnership documents',
      icon: HeartHandshake,
      href: '/admin/fundraising/partners',
      color: 'bg-emerald-600',
      badge: inboundCount('fundraising') > 0 ? inboundCount('fundraising') : undefined,
      requiredPermission: 'fundraising:read',
    },
    {
      title: 'AI Agent',
      description:
        inboundCount('fundraising_outreach') > 0
          ? `${inboundCount('fundraising_outreach')} outreach reply${
              inboundCount('fundraising_outreach') === 1 ? '' : 's'
            } need attention — open Fundraising Agent → Needs reply`
          : 'Governed agent hub — Fundraising outreach and Customer care drafts are live; more sectors coming later',
      icon: Bot,
      href:
        inboundCount('fundraising_outreach') > 0 ? '/admin/fundraising/agent' : '/admin/agent',
      color: 'bg-indigo-600',
      badge:
        inboundCount('fundraising_outreach') > 0 ? inboundCount('fundraising_outreach') : undefined,
      /** Phase B4: agent:read (legacy aliases still honour fundraising/messages/bespoke read). */
      requiredPermission: 'agent:read',
    },
    {
      title: 'Invoice preview',
      description: 'Build and preview tax invoices before sending',
      icon: FileText,
      href: '/admin/invoices/preview',
      color: 'bg-orange-500',
      requiredPermission: 'invoices:read'
    },
    {
      title: 'Community Board',
      description: 'Manage community posts and discussions',
      icon: MessageCircle,
      href: '/admin/community',
      color: 'bg-cyan-500',
      badge: inboundCount('community') > 0 ? inboundCount('community') : undefined,
      requiredPermission: 'community:read'
    },
    {
      title: 'Product Reviews',
      description: 'Approve or hide customer product reviews',
      icon: Star,
      href: '/admin/reviews',
      color: 'bg-amber-500',
      requiredPermission: 'community:read'
    },
    {
      title: 'Administrator settings',
      description: 'Super admin only — register staff emails, roles, and permissions',
      icon: Shield,
      href: '/admin/administrator-settings',
      color: 'bg-slate-600',
      /** Registry UI is role-gated (super_admin), not only admin:manage. */
      requiredPermission: 'admin:manage',
      superAdminOnly: true,
    },
    {
      title: t('admin.settings.title'),
      description: t('admin.settings.subtitle'),
      icon: Settings,
      href: '/admin/settings',
      color: 'bg-gray-500',
      requiredPermission: 'settings:personal' // Personal Admin Settings (password, profile, notifications)
    },
    {
      title: 'Selpic A',
      description: 'Selpic A: AI Tax & Bookkeeping Analyzer',
      icon: Calculator,
      href: accountingBaseUrl,
      color: 'bg-amber-500',
      requiredPermission: 'accounting:read',
      isExternal: true
    }
  ].filter(action => {
    if ((action as { superAdminOnly?: boolean }).superAdminOnly && adminUser?.role !== 'super_admin') {
      return false
    }
    if (!action.requiredPermission) return true
    if (action.title === 'Selpic A') {
      return canSeeSelpicAQuickAction(adminUser)
    }
    if (action.requiredPermission === 'settings:personal') {
      return adminHasAdminSettingsPageAccess(adminUser)
    }
    return hasPermission(action.requiredPermission)
  }), [adminUser, permissionUpdateKey, hasPermission, isAccountingManager, hasPayrollAccessOnly, t, salesUnreadCount, inboundSummary])

  const recentActivities = useMemo(
    () => getDashboardImportantActivities(activityLogs, DASHBOARD_RECENT_ACTIVITY_LIMIT),
    [activityLogs]
  )

  return (
    <AdminRoute>
      <div className="min-h-screen bg-gray-50">
        {/* 주문 알림 */}
        <AdminOrderNotification />
        
        {/* Sales Notifications */}
        {salesUnreadCount > 0 && (
          <div className="fixed top-4 right-4 z-50 space-y-3">
            {(notifications || []).filter(n => !n.isRead).slice(0, 3).map((notification) => (
              <div
                key={notification.id}
                className={`max-w-sm w-full bg-white rounded-lg shadow-lg border ${
                  notification.type === 'goal_achieved' 
                    ? 'border-green-300 bg-green-50' 
                    : 'border-orange-300 bg-orange-50'
                } p-4 animate-in slide-in-from-right-2 duration-300`}
              >
                <div className="flex items-start space-x-3">
                  <div className="flex-shrink-0">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                      notification.type === 'goal_achieved' 
                        ? 'bg-green-100' 
                        : 'bg-orange-100'
                    }`}>
                      {notification.type === 'goal_achieved' ? (
                        <TrendingUp className="w-4 h-4 text-green-600" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-orange-600" />
                      )}
                    </div>
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className={`text-sm font-medium ${
                        notification.type === 'goal_achieved' 
                          ? 'text-green-900' 
                          : 'text-orange-900'
                      }`}>
                        {notification.title}
                      </p>
                      <button
                        onClick={() => markNotificationAsRead(notification.id)}
                        className="text-gray-400 hover:text-gray-600"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <p className={`mt-1 text-sm ${
                      notification.type === 'goal_achieved' 
                        ? 'text-green-700' 
                        : 'text-orange-700'
                    }`}>
                      {notification.message}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-xs text-gray-500">
                        {new Date(notification.timestamp).toLocaleString()}
                      </span>
                      <button
                        onClick={() => markNotificationAsRead(notification.id)}
                        className="text-xs text-indigo-600 hover:text-indigo-700"
                      >
                        Mark as read
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {salesUnreadCount > 3 && (
              <div className="bg-white rounded-lg shadow-lg border border-gray-200 p-3 text-center">
                <p className="text-sm text-gray-600">
                  {salesUnreadCount - 3} more notification{salesUnreadCount - 3 > 1 ? 's' : ''}
                </p>
                <button
                  onClick={() => markAllNotificationsAsRead()}
                  className="mt-2 text-xs text-indigo-600 hover:text-indigo-700"
                >
                  Mark all as read
                </button>
              </div>
            )}
          </div>
        )}
      {/* 헤더 */}
      <header className="bg-white shadow-sm border-b border-gray-200 relative z-30">
        <div className="flex items-center justify-between px-4 py-4">
          <div className="flex items-center space-x-4">
            <div>
              <h1 className="text-xl font-semibold text-gray-900">{t('admin.dashboard.title')}</h1>
              <p className="text-sm text-gray-500">{adminUser ? `${getGreeting()}, ${adminUser.username}!` : t('admin.dashboard.greeting.default')}</p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
              <button
                onClick={handleLogout}
                className="flex items-center space-x-2 px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>{t('admin.common.logout')}</span>
              </button>
          </div>
        </div>
      </header>

      {/* 메인 콘텐츠 */}
      <main className="p-6">
          <AdminInboundAlertBanner />
          {/* 통계 카드 */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {stats.map((stat, index) => (
              <div key={index} className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">{stat.title}</p>
                    <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
                    <p className="text-sm text-green-600 flex items-center">
                      <TrendingUp className="h-4 w-4 mr-1" />
                      {stat.change}
                    </p>
                  </div>
                  <div className={`p-3 rounded-full ${stat.color}`}>
                    <stat.icon className="h-6 w-6 text-white" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Bank transfer orders need explicit visibility (status stays pending until admin marks paid) */}
          <AdminCollapsibleSection
            storageKey="admin.section.dashboard.bank-transfer"
            defaultOpen={true}
            className="mb-8"
            cardClassName="border-amber-200"
            title={
              <span className="inline-flex items-center gap-2">
                <Building2 className="h-5 w-5 text-amber-700" aria-hidden />
                Bank transfer — awaiting payment
                <span className="text-sm font-medium text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                  {pendingBankOrders.length}
                </span>
              </span>
            }
            description="Bank transfer orders stay «pending» until you confirm payment. Open an order to mark it paid or send the receipt."
            headerRight={
              <Link
                href="/admin/orders"
                className="text-sm font-medium text-indigo-600 hover:text-indigo-800"
              >
                View all orders →
              </Link>
            }
          >
            {pendingBankOrders.length === 0 ? (
              <p className="text-sm text-gray-500">
                No bank transfer orders awaiting payment.
              </p>
            ) : (
              <div className="overflow-x-auto border border-gray-100 rounded-lg">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-left text-gray-600">
                      <th className="px-3 py-2 font-medium">ID</th>
                      <th className="px-3 py-2 font-medium">Customer</th>
                      <th className="px-3 py-2 font-medium">Total</th>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium" />
                    </tr>
                  </thead>
                  <tbody>
                    {pendingBankOrders.map((o) => (
                      <tr key={o.id} className="border-t border-gray-100 hover:bg-gray-50/80">
                        <td className="px-3 py-2 font-mono text-xs">{o.id}</td>
                        <td className="px-3 py-2">{o.customer?.name || '—'}</td>
                        <td className="px-3 py-2">{formatCurrency(o.total || 0, currency)}</td>
                        <td className="px-3 py-2 text-gray-600 whitespace-nowrap">
                          {new Date(o.createdAtIso).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Link
                            href={`/admin/orders/${o.id}`}
                            className="text-indigo-600 hover:text-indigo-800 font-medium"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCollapsibleSection>

          {hasPermission('orders:read') && (
            <AdminCollapsibleSection
              storageKey="admin.section.dashboard.etsy"
              defaultOpen={true}
              className="mb-8"
              cardClassName="border-orange-200"
              title={
                <span className="inline-flex items-center gap-2">
                  <Plug className="h-5 w-5 text-orange-600" aria-hidden />
                  Etsy shop
                </span>
              }
              description={
                <>
                  Pull Etsy orders into the same ledger as your website. Connection and env setup live in{' '}
                  <Link href="/admin/integrations" className="font-medium text-orange-700 hover:text-orange-900">
                    Integrations
                  </Link>
                  .
                </>
              }
              headerRight={
                <Link
                  href="/admin/integrations"
                  className="text-sm font-medium text-orange-700 hover:text-orange-900 shrink-0"
                >
                  Integration details →
                </Link>
              }
            >
              {etsyBanner && (
                <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800">
                  {etsyBanner}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
                {etsyConn?.connected ? (
                  <span className="text-green-700 font-medium">
                    Connected{etsyConn.shopName ? ` · ${etsyConn.shopName}` : ''}
                    {etsyConn.shopId ? ` (shop ${etsyConn.shopId})` : ''}
                  </span>
                ) : (
                  <span className="text-amber-800">Not connected</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {!etsyConn?.connected ? (
                  <button
                    type="button"
                    onClick={() => startEtsyOAuth('/admin/dashboard')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 text-white text-sm font-medium hover:bg-orange-700"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Connect Etsy shop
                  </button>
                ) : (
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
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 text-white text-sm font-medium hover:bg-orange-700 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-4 w-4 ${etsySyncBusy ? 'animate-spin' : ''}`} />
                    {etsySyncBusy ? 'Syncing…' : 'Sync open orders from Etsy'}
                  </button>
                )}
              </div>
            </AdminCollapsibleSection>
          )}

          <AdminCollapsibleSection
            storageKey="admin.section.dashboard.unified-orders"
            defaultOpen={true}
            className="mb-8"
            title={
              <span className="inline-flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-indigo-600" aria-hidden />
                Unified orders
              </span>
            }
            description="Website and Etsy (and future channels) in one list. Click a row for a quick summary, or open the full order page."
            headerRight={
              <Link href="/admin/orders" className="text-sm font-medium text-indigo-600 hover:text-indigo-800 shrink-0">
                Full orders page →
              </Link>
            }
          >
            {dashboardRecentSlice.length === 0 ? (
              <p className="text-sm text-gray-500">No orders in the ledger yet.</p>
            ) : (
              <>
              <div
                className={`border border-gray-100 rounded-lg ${
                  ordersExpanded ? 'max-h-[480px] overflow-auto' : 'overflow-x-auto'
                }`}
              >
                <table className="min-w-full text-sm">
                  <thead className={ordersExpanded ? 'sticky top-0 z-10' : undefined}>
                    <tr className="bg-gray-50 text-left text-gray-600">
                      <th className="px-3 py-2 font-medium">Source</th>
                      <th className="px-3 py-2 font-medium">Order</th>
                      <th className="px-3 py-2 font-medium">Customer</th>
                      <th className="px-3 py-2 font-medium max-w-[12rem]">Personalization</th>
                      <th className="px-3 py-2 font-medium">Total</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboardVisibleOrders.map((o) => {
                      const plat = orderPlatformBadge(o)
                      const pers = summarizeOrderPersonalization(o, 160)
                      return (
                        <tr
                          key={o.id}
                          className="border-t border-gray-100 hover:bg-indigo-50/40 cursor-pointer"
                          onClick={() => setDashboardOrderDetailId(o.id)}
                        >
                          <td className="px-3 py-2 align-top">
                            <span className={plat.className}>{plat.text}</span>
                          </td>
                          <td className="px-3 py-2 align-top font-mono text-xs whitespace-nowrap">{o.id}</td>
                          <td className="px-3 py-2 align-top">
                            <div className="font-medium text-gray-900">{o.customer?.name || '—'}</div>
                            <div className="text-xs text-gray-500 truncate max-w-[10rem]">{o.customer?.email}</div>
                          </td>
                          <td
                            className="px-3 py-2 align-top max-w-[12rem] text-xs text-gray-800"
                            title={pers === '—' ? undefined : pers}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="line-clamp-2 whitespace-pre-wrap break-words">{pers}</span>
                          </td>
                          <td className="px-3 py-2 align-top whitespace-nowrap">
                            {formatCurrency(o.total || 0, currency)}
                          </td>
                          <td className="px-3 py-2 align-top" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={o.status}
                              onChange={(e) => {
                                void applyDashboardStatusChange(o.id, e.target.value as OrderStatus)
                              }}
                              className="text-xs border border-gray-300 rounded-md px-2 py-1 bg-white max-w-[9rem]"
                              aria-label="Order status"
                            >
                              <option value="pending">Pending</option>
                              <option value="paid">Paid</option>
                              <option value="approved">Approved</option>
                              <option value="processing">Processing</option>
                              <option value="shipped">Shipped</option>
                              <option value="ready_for_collection">Ready for collection</option>
                              <option value="collected">Collected</option>
                              <option value="delivered">Delivered</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </td>
                          <td className="px-3 py-2 align-top text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <div className="flex flex-wrap justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setDashboardOrderDetailId(o.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-200 text-xs text-gray-800 hover:bg-gray-50"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Quick view
                              </button>
                              <Link
                                href={`/admin/orders/${o.id}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 text-indigo-700 text-xs hover:bg-indigo-100"
                              >
                                Open
                              </Link>
                              <button
                                type="button"
                                disabled={!!shippingLabelBusyId}
                                title="Open shipping label PDF"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  void (async () => {
                                    setShippingLabelBusyId(o.id)
                                    try {
                                      const r = await openInternalShippingLabelPdf(o.id, {
                                        onOrderMerged: (ord) => mergeOrdersFromServer([ord]),
                                      })
                                      if (!r.ok) window.alert(r.error || 'Failed to open label')
                                    } finally {
                                      setShippingLabelBusyId(null)
                                    }
                                  })()
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-300 text-xs text-gray-800 bg-white hover:bg-gray-50 disabled:opacity-50"
                              >
                                {shippingLabelBusyId === o.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Printer className="h-3.5 w-3.5" />
                                )}
                                Label
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {hiddenDashboardOrderCount > 0 ? (
                <div className="mt-3 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setOrdersExpanded((current) => !current)}
                    aria-expanded={ordersExpanded}
                    className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    {ordersExpanded
                      ? 'Show fewer orders'
                      : `Show ${hiddenDashboardOrderCount} more recent order${
                          hiddenDashboardOrderCount === 1 ? '' : 's'
                        }`}
                  </button>
                </div>
              ) : null}
              </>
            )}
          </AdminCollapsibleSection>

          {/* 빠른 액션 */}
          <AdminCollapsibleSection
            storageKey="admin.section.dashboard.quick-actions"
            defaultOpen={true}
            className="mb-8"
            title={t('admin.dashboard.sections.quickActions')}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {quickActions.map((action, index) => {
                  // Selpic A 카드 - 클릭 시 모달 표시
                  if (action.title === 'Selpic A') {
                    const showAdminAccess = canUseSelpicAAdminAccess(adminUser)
                    const payrollOnly = isSelpicAPayrollOnlyAdmin(adminUser)

                    return (
                      <React.Fragment key={index}>
                        <div
                          onClick={() => setShowSELPICAModal(true)}
                          className="block p-4 border border-gray-200 rounded-lg hover:border-gray-300 hover:shadow-md transition-all duration-200 relative bg-gradient-to-br from-amber-50 to-orange-50 cursor-pointer"
                        >
                          <div className="flex items-center space-x-3">
                            <div className={`p-2 rounded-lg ${action.color} relative`}>
                              <action.icon className="h-5 w-5 text-white" />
                            </div>
                            <div className="flex-1">
                              <h4 className="font-medium text-gray-900">{action.title}</h4>
                              <p className="text-sm text-gray-500">{action.description}</p>
                            </div>
                          </div>
                        </div>

                        {showSELPICAModal && (
                          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                            <div className="bg-white rounded-lg shadow-xl p-6 max-w-md w-full mx-4">
                              <div className="flex items-center justify-between mb-4">
                                <h3 className="text-xl font-semibold text-gray-900">Selpic A Access</h3>
                                <button
                                  type="button"
                                  onClick={() => setShowSELPICAModal(false)}
                                  className="text-gray-400 hover:text-gray-600"
                                >
                                  <X className="h-5 w-5" />
                                </button>
                              </div>

                              <p className="text-sm text-gray-600 mb-6">
                                {showAdminAccess
                                  ? 'Admin Access opens the full accounting workspace. Staff Access is for employee ID and password (personal payroll).'
                                  : payrollOnly
                                    ? 'Use Staff Access with your employee login for payslips and timesheets. Admin Access is for accounting managers only.'
                                    : 'Use Staff Access with your employee login for personal payroll.'}
                              </p>

                              <div className="space-y-3">
                                {showAdminAccess && adminUser && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const url = buildSelpicAAdminSsoUrl(adminUser)
                                      window.open(url, '_blank')
                                      setShowSELPICAModal(false)
                                    }}
                                    className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
                                  >
                                    <Calculator className="h-5 w-5" />
                                    Admin Access
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    window.open(buildSelpicAStaffLoginUrl(), '_blank')
                                    setShowSELPICAModal(false)
                                  }}
                                  className="w-full py-3 px-4 bg-amber-600 text-white rounded-lg font-semibold hover:bg-amber-700 transition-colors flex items-center justify-center gap-2"
                                >
                                  <Users className="h-5 w-5" />
                                  Staff Access (employee login)
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    )
                  }
                  
                  // 일반 카드
                  return (
                    <a
                      key={index}
                      href={action.href}
                      className="block p-4 border border-gray-200 rounded-lg hover:border-gray-300 hover:shadow-md transition-all duration-200 relative"
                    >
                      <div className="flex items-center space-x-3">
                        <div className={`p-2 rounded-lg ${action.color} relative`}>
                          <action.icon className="h-5 w-5 text-white" />
                          {action.badge && (
                            <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-semibold rounded-full h-5 w-5 flex items-center justify-center">
                              {action.badge}
                            </span>
                          )}
                        </div>
                        <div>
                          <h4 className="font-medium text-gray-900">{action.title}</h4>
                          <p className="text-sm text-gray-500">{action.description}</p>
                        </div>
                      </div>
                    </a>
                  )
                })}
            </div>
          </AdminCollapsibleSection>

          {/* Recent Activities — curated high-signal admin events only */}
          <AdminCollapsibleSection
            storageKey="admin.section.dashboard.recent-activities"
            defaultOpen={false}
            title={t('admin.dashboard.sections.recentActivities')}
            description="Important account, product, CMS, promo, media, and fundraising changes. Routine sign-ins stay in the full Activity Log."
            headerRight={
              adminUser?.role === 'super_admin' ? (
                <Link
                  href="/admin/settings?tab=activity-log"
                  className="shrink-0 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                >
                  View full log →
                </Link>
              ) : undefined
            }
          >
            <div className="space-y-4">
              {recentActivities.length === 0 ? (
                <p className="text-sm text-gray-500">
                  No important activity yet. Account, product, CMS, promo, media, and fundraising changes will appear here.
                </p>
              ) : (
                recentActivities.map((activity) => (
                  <div key={activity.id} className="flex items-center space-x-3">
                    <div
                      className={`p-2 rounded-full ${
                        activity.tone === 'success'
                          ? 'bg-green-100'
                          : activity.tone === 'warning'
                            ? 'bg-yellow-100'
                            : activity.tone === 'danger'
                              ? 'bg-red-100'
                              : 'bg-blue-100'
                      }`}
                    >
                      <AlertCircle
                        className={`h-4 w-4 ${
                          activity.tone === 'success'
                            ? 'text-green-600'
                            : activity.tone === 'warning'
                              ? 'text-yellow-600'
                              : activity.tone === 'danger'
                                ? 'text-red-600'
                                : 'text-blue-600'
                        }`}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{activity.title}</p>
                      <p className="text-xs text-gray-500 truncate">
                        {activity.detail} • {activity.timeLabel}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </AdminCollapsibleSection>

        {dashboardDetailOrder && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50"
            onClick={() => setDashboardOrderDetailId(null)}
            role="presentation"
          >
            <div
              className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 relative"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="dash-order-modal-title"
            >
              <button
                type="button"
                onClick={() => setDashboardOrderDetailId(null)}
                className="absolute top-3 right-3 p-2 rounded-lg text-gray-500 hover:bg-gray-100"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
              {(() => {
                const o = dashboardDetailOrder
                const plat = orderPlatformBadge(o)
                const pers = summarizeOrderPersonalization(o, 2000)
                return (
                  <>
                    <h2 id="dash-order-modal-title" className="text-lg font-semibold text-gray-900 pr-10 mb-3">
                      Order summary
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      <span className={plat.className}>{plat.text}</span>
                      <span className="text-xs font-mono text-gray-600">{o.id}</span>
                    </div>
                    <div className="space-y-3 text-sm text-gray-700">
                      <p>
                        <span className="font-medium text-gray-900">Customer: </span>
                        {o.customer?.name} · {o.customer?.email}
                      </p>
                      <p>
                        <span className="font-medium text-gray-900">Status: </span>
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ml-1 ${DASH_STATUS_COLORS[o.status] || 'bg-gray-100 text-gray-800'}`}
                        >
                          {o.status}
                        </span>
                      </p>
                      <p>
                        <span className="font-medium text-gray-900">Total: </span>
                        {formatCurrency(o.total || 0, currency)}
                      </p>
                      <div>
                        <span className="font-medium text-gray-900 block mb-1">Personalization</span>
                        <p className="text-xs whitespace-pre-wrap bg-gray-50 border border-gray-100 rounded-lg p-3 text-gray-800">
                          {pers}
                        </p>
                      </div>
                      <div>
                        <span className="font-medium text-gray-900 block mb-1">Items</span>
                        <ul className="text-xs space-y-1 list-disc pl-4">
                          {o.items.slice(0, 8).map((it, i) => (
                            <li key={i}>
                              {it.name} ×{it.quantity}
                            </li>
                          ))}
                          {o.items.length > 8 && <li>+{o.items.length - 8} more</li>}
                        </ul>
                      </div>
                    </div>
                    <div className="mt-6 flex flex-wrap gap-2">
                      <Link
                        href={`/admin/orders/${o.id}`}
                        className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
                        onClick={() => setDashboardOrderDetailId(null)}
                      >
                        Open full order page
                      </Link>
                      <button
                        type="button"
                        disabled={!!shippingLabelBusyId}
                        title="Open shipping label PDF"
                        onClick={() => {
                          void (async () => {
                            if (!dashboardDetailOrder) return
                            setShippingLabelBusyId(dashboardDetailOrder.id)
                            try {
                              const r = await openInternalShippingLabelPdf(dashboardDetailOrder.id, {
                                onOrderMerged: (ord) => mergeOrdersFromServer([ord]),
                              })
                              if (!r.ok) window.alert(r.error || 'Failed to open label')
                            } finally {
                              setShippingLabelBusyId(null)
                            }
                          })()
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm text-gray-800 bg-white hover:bg-gray-50 disabled:opacity-50"
                      >
                        {shippingLabelBusyId === dashboardDetailOrder.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Printer className="h-4 w-4" />
                        )}
                        Print shipping label
                      </button>
                    </div>
                  </>
                )
              })()}
            </div>
          </div>
        )}

        </main>
      </div>
    </AdminRoute>
  )
} 