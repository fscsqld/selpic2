'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { CreditCard, Building2, DollarSign, ArrowLeft, ArrowRight, Check, ChevronDown, Wallet, HelpCircle, BadgeCheck, ShieldCheck } from 'lucide-react'
import Link from 'next/link'
import Header from '@/components/Header'
import { useStore } from '@/lib/store'
import { useTranslation } from '@/lib/useTranslation'
import {
  mergePersistedSiteConfig,
  normalizeRehydratedContentStoreState,
  useContentStore,
  type ShippingOption
} from '@/lib/contentStore'
import { useUserAuth } from '@/lib/userAuth'
import { getGradeInfo } from '@/lib/vipGradeConfig'
import { updateUserGrade } from '@/lib/userGradeUtils'
import { useCustomerOrdersLedgerSync } from '@/lib/useCustomerOrdersLedgerSync'
import {
  buildVipGradeUserPatch,
  fetchMyVipGradeFromServer,
} from '@/lib/syncStorefrontVipGradeFromServer'
import AustralianAddressForm, { AddressData } from '@/components/AustralianAddressForm'
import { getStorefrontLinePriceBreakdown, getStorefrontLineUnitPrice } from '@/lib/storefrontLinePrice'
import { isValidAuPhone } from '@/lib/phone'
import { getPaymentFee } from '@/lib/checkout/paymentFee'
import { formatGstIncludedOnMerchandise } from '@/lib/checkout/gstInclusive'
import {
  computePromoDiscountForCart,
  formatPromoCustomerOffer,
  formatPromoDiscountCaption,
  formatPromoCodeDiscountCaption,
  validatePromoCodeForCheckout,
} from '@/lib/checkout/promoCheckoutDiscount'
import {
  isGameLevel5PromoCode,
  type GamePromoCheckoutRecord,
} from '@/lib/gamePromoCheckout'
import { buildOrderShippingSnapshot } from '@/lib/shipping/shippingSnapshot'
import {
  chargedShippingContextForCart,
  computeChargedShippingPrice,
  describeVipFreeShippingForCart,
  isExpressPostShippingOption,
} from '@/lib/shipping/computeChargedShippingPrice'
import {
  getCartShippingRequirement,
  mergeShippingOptionsForCart,
  cartPrefersTrackedLetterOverUntracked,
  cartQualifiesForFreeTrackedDefault,
  preferredDefaultShippingOptionId,
} from '@/lib/shipping/productShippingEligibility'
import {
  resolveTrackedLetterListPrice,
  trackedLetterCheckoutPriceHint,
} from '@/lib/shipping/trackedLetterCustomerCopy'
import type { OrderRecord } from '@/lib/store'
import { cartContainsMarketSGoods, MARKET_S_HYGIENE_CHECKOUT } from '@/lib/marketSHygieneCopy'
import FreeShippingProximityNudge from '@/components/FreeShippingProximityNudge'
import { getStorefrontAvailablePurchaseQty } from '@/lib/likedProductStock'
import { repairCartLinesAgainstCatalog } from '@/lib/cartLinePriceRepair'
import {
  buildOrderItemPreorderSnapshot,
  isMarketSPreorderClosed,
  isMarketSPreorderOpen,
  MARKET_S_PREORDER_CHECKOUT_ACK,
  MARKET_S_PREORDER_CLOSED_CART_NOTE,
  orderHasPreorderItems,
} from '@/lib/marketSPreorder'
import { getCheckoutDispatchNote } from '@/lib/orderDispatchTime'
import { paymentOrderLimitMessage } from '@/lib/checkout/checkoutAdminGuards'

export default function CheckoutPage() {
  const router = useRouter()
  const { cart, products, orders, clearCart, mergeOrdersFromServer, _hasHydrated: storeHydrated } = useStore()
  const promoProductNames = Object.fromEntries(products.map((p) => [String(p.id), p.name]))
  const { isLoggedIn, isDemo, user: currentUser, updateUser } = useUserAuth()
  const vipMember = Boolean(isLoggedIn && currentUser && !isDemo)
  useCustomerOrdersLedgerSync()
  const { 
    getActiveShippingOptions, 
    getDefaultShippingOption,
    getPaymentOptionByType,
    getActivePaymentOptions,
    validatePromoCode,
    getPromoCodeByCode,
    incrementPromoCodeUsage,
    promoCodes,
    getVIPGradeBenefitForCheckout,
    _hasHydrated
  } = useContentStore()
  // Subscribe so threshold/message updates from admin always drive shipping math
  const freeShippingSettings = useContentStore((s) => s.freeShippingSettings)
  // 강제 리렌더 트리거: 관리자가 VIP 설정 또는 Promo Code를 변경해도 즉시 반영되도록 store 구독
  const [storeVersion, setStoreVersion] = useState(0)
  useEffect(() => {
    const unsubscribe = (useContentStore as any).subscribe?.(() => {
      setStoreVersion((v: number) => v + 1)
    })
    
    // content-store-updated 이벤트 리스너 추가
    const handleContentStoreUpdate = () => {
      setStoreVersion((v: number) => v + 1)
    }
    
    if (typeof window !== 'undefined') {
      window.addEventListener('content-store-updated', handleContentStoreUpdate)
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'content-store' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as { state?: Record<string, unknown> }
          const remote = parsed?.state
          if (remote && typeof remote === 'object') {
            const merged = mergePersistedSiteConfig(remote, useContentStore.getState())
            normalizeRehydratedContentStoreState(merged)
            useContentStore.setState(merged)
          }
        } catch {
          /* ignore */
        }
      }
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage)
    }
    
    return () => {
      if (unsubscribe) unsubscribe()
      if (typeof window !== 'undefined') {
        window.removeEventListener('content-store-updated', handleContentStoreUpdate)
        window.removeEventListener('storage', onStorage)
      }
    }
  }, [])
  
  // Get payment options from Content Store
  const allActivePaymentOptions = getActivePaymentOptions()
  const fallbackStripeOption = {
    id: 'stripe-hosted-checkout',
    type: 'stripe',
    name: 'Stripe Checkout',
    description: 'Secure checkout hosted by Stripe.',
    fee: 0,
    isActive: true,
    requiresAuth: true,
  } as any
  const paymentOptions = allActivePaymentOptions.filter((option) =>
    option.type === 'stripe' || option.type === 'bank'
  )
  if (!paymentOptions.some((option) => option.type === 'stripe')) {
    paymentOptions.unshift(fallbackStripeOption)
  }
  const defaultPaymentOption = paymentOptions[0]
  
  const { t } = useTranslation()

  // Ensure checkout discounts use server VIP (admin manual override ∪ sales), same as payment APIs.
  useEffect(() => {
    if (!_hasHydrated || !isLoggedIn || !currentUser?.id) return
    let cancelled = false
    ;(async () => {
      const remote = await fetchMyVipGradeFromServer()
      if (cancelled) return
      if (remote) {
        const patch = buildVipGradeUserPatch(remote)
        const latest = useUserAuth.getState().user
        if (latest && latest.id === currentUser.id) {
          const unchanged =
            latest.currentGrade === patch.currentGrade &&
            Boolean(latest.manualGradeOverride) === patch.manualGradeOverride &&
            (latest.totalSalesAmount || 0) === patch.totalSalesAmount
          if (!unchanged) {
            updateUser(currentUser.id, patch)
          }
          if (patch.manualGradeOverride) return
        }
      }
      const userAfter = useUserAuth.getState().user
      if (userAfter && !userAfter.manualGradeOverride) {
        updateUserGrade(userAfter, orders, updateUser)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [_hasHydrated, isLoggedIn, currentUser?.id, orders, updateUser])

  useEffect(() => {
    if (!storeHydrated) return
    const repaired = repairCartLinesAgainstCatalog(cart, products)
    const changed =
      repaired.length !== cart.length ||
      repaired.some((item, index) => {
        const prev = cart[index]
        return (
          !prev ||
          prev.quantity !== item.quantity ||
          prev.product?.id !== item.product?.id ||
          prev.product?.price !== item.product?.price ||
          prev.product?.subcategory !== item.product?.subcategory ||
          prev.product?.customizationMode !== item.product?.customizationMode ||
          Boolean((prev.product as { mixedLabelsSheetBundles?: unknown })?.mixedLabelsSheetBundles) !==
            Boolean((item.product as { mixedLabelsSheetBundles?: unknown })?.mixedLabelsSheetBundles) ||
          JSON.stringify(prev.customizations || {}) !== JSON.stringify(item.customizations || {})
        )
      })
    if (changed) useStore.setState({ cart: repaired })
  }, [cart, products, storeHydrated])
  
  // Restrict letter services when merchandise or total packed weight requires a parcel.
  // Canonical store products take precedence over cart snapshots.
  const allShippingOptions = getActiveShippingOptions()
  const trackedLetterListPrice = resolveTrackedLetterListPrice(allShippingOptions)
  const shippingLines = cart.map((item) => {
    const product = products.find((row) => row.id === item.product.id) || item.product
    return {
      product: {
        ...product,
        price: getStorefrontLineUnitPrice(product, item.customizations),
      },
      quantity: item.quantity,
    }
  })
  const shippingRequirement = getCartShippingRequirement(shippingLines)
  const cartHasMarketS = cartContainsMarketSGoods(
    cart.map((item) => products.find((product) => product.id === item.product.id) || item.product)
  )
  const cartHasPreorder = cart.some((item) => {
    const source = products.find((product) => product.id === item.product.id) || item.product
    return isMarketSPreorderOpen(source)
  })
  const shippingOptions = mergeShippingOptionsForCart(
    allShippingOptions,
    shippingRequirement,
    {
      marketSLetterFreeWhenThresholdMet:
        freeShippingSettings.marketSUntrackedLetterFreeWhenThresholdMet,
    }
  ) as ShippingOption[]
  const configuredDefaultShippingOption = getDefaultShippingOption()
  const merchandiseSubtotalForShip = cart.reduce((sum, item) => {
    if (!item?.product) return sum
    const quantity =
      typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
        ? item.quantity
        : 0
    const product = products.find((row) => row.id === item.product.id) || item.product
    return sum + getStorefrontLineUnitPrice(product, item.customizations) * quantity
  }, 0)
  const preferTrackedLetter =
    shippingRequirement.allowUntrackedMaskLetter &&
    cartPrefersTrackedLetterOverUntracked(shippingLines, merchandiseSubtotalForShip)
  let vipFreeShippingForDefault = false
  if (vipMember && currentUser && currentUser.currentGrade !== undefined) {
    vipFreeShippingForDefault = Boolean(
      getVIPGradeBenefitForCheckout(currentUser.currentGrade, merchandiseSubtotalForShip)?.freeShipping
    )
  }
  const freeTrackedDefault = cartQualifiesForFreeTrackedDefault({
    merchandiseSubtotal: merchandiseSubtotalForShip,
    freeShippingEnabled: Boolean(freeShippingSettings.enabled),
    freeShippingThreshold: Number(freeShippingSettings.threshold),
    vipFreeShipping: vipFreeShippingForDefault,
  })
  const defaultShippingOptionId = preferredDefaultShippingOptionId({
    requirement: shippingRequirement,
    preferTrackedLetter,
    freeTrackedDefault,
    configuredDefaultId: configuredDefaultShippingOption?.id,
    availableOptionIds: shippingOptions.map((option) => option.id),
  })
  const defaultShippingOption =
    shippingOptions.find((option) => option.id === defaultShippingOptionId) ||
    shippingOptions[0]
  
  // CRITICAL: Check cart length first before any other hooks to prevent hooks mismatch
  const hasCartItems = cart.length > 0
  const getAvailableStock = (productId: string) => {
    const storeProduct = products.find(p => p.id === productId)
    if (!storeProduct) return 0
    const qty = getStorefrontAvailablePurchaseQty(storeProduct)
    return Number.isFinite(qty) ? qty : Infinity
  }
  const closedPreorderItems = cart.filter((item) => {
    const source = products.find((p) => p.id === item.product.id) || item.product
    return isMarketSPreorderClosed(source)
  })
  const insufficientItems = cart.filter(item => item.quantity > getAvailableStock(item.product.id))
  
  // Safe translation wrapper to prevent runtime errors
  const safeT = (key: string, fallback: string = '') => {
    try {
      return t(key) || fallback
    } catch (error) {
      console.warn(`Translation error for key: ${key}`, error)
      return fallback
    }
  }
  
  // ALL HOOKS MUST BE CALLED FIRST, BEFORE ANY FUNCTIONS THAT USE THEM
  const [isProcessing, setIsProcessing] = useState(false)
  const [skipEmptyCartRedirect, setSkipEmptyCartRedirect] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<string>(defaultPaymentOption?.type || 'stripe')
  const [checkoutNotice, setCheckoutNotice] = useState<{ type: 'error' | 'info' | 'success'; message: string } | null>(null)
  const [activeSwiftTooltipAccountId, setActiveSwiftTooltipAccountId] = useState<string | null>(null)
  
  // Initialize payment method with default option
  useEffect(() => {
    if (!defaultPaymentOption) return
    const exists = paymentOptions.some((opt) => opt.type === paymentMethod)
    if (!exists) {
      setPaymentMethod(defaultPaymentOption.type)
    }
  }, [defaultPaymentOption, paymentMethod, paymentOptions])
  const [selectedShipping, setSelectedShipping] = useState<ShippingOption | null>(null)
  const [shippingChoiceLocked, setShippingChoiceLocked] = useState(false)
  
  // Keep the unpaid/free-shipping default in sync until the customer picks an option.
  useEffect(() => {
    if (!defaultShippingOption) return
    const selectionIsAvailable =
      selectedShipping && shippingOptions.some((option) => option.id === selectedShipping.id)
    if (shippingChoiceLocked && selectionIsAvailable) return
    if (!selectedShipping || selectedShipping.id !== defaultShippingOption.id) {
      setSelectedShipping(defaultShippingOption)
    }
  }, [defaultShippingOption, selectedShipping, shippingOptions, shippingChoiceLocked])
  const [showShippingOptions, setShowShippingOptions] = useState(false)
  const [marketSHygieneAck, setMarketSHygieneAck] = useState(false)
  const [preorderAck, setPreorderAck] = useState(false)
  const checkoutDispatchNote = getCheckoutDispatchNote({
    selected: selectedShipping,
    options: shippingOptions,
    expanded: showShippingOptions,
    preorderLineCount: cart.filter((item) =>
      isMarketSPreorderOpen(products.find((product) => product.id === item.product.id) || item.product)
    ).length,
    lineCount: cart.length,
  })
  const [promoCodeInput, setPromoCodeInput] = useState('')
  const [appliedPromoCode, setAppliedPromoCode] = useState<{ code: string; discount: number } | null>(null)
  const [appliedGamePromo, setAppliedGamePromo] = useState<GamePromoCheckoutRecord | null>(null)
  const [promoCodeError, setPromoCodeError] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '+61 ', // 호주 국가 코드만 기본값
    depositorName: '',
    deliveryContact: '+61 ',
  })
  
  const [addressData, setAddressData] = useState<AddressData>({
    streetAddress: '',
    suburb: '',
    state: '',
    postcode: '',
    country: 'AU' // 기본값을 호주로 설정
  })

  // 로그인 사용자: 체크아웃 폼에 계정 정보 자동 입력 → 주문 시 customer.email이 user.email과 일치해 Order History에 표시됨
  useEffect(() => {
    if (!isLoggedIn || !currentUser) return
    const nameParts = (currentUser.name || '').trim().split(/\s+/)
    const firstName = nameParts[0] || ''
    const lastName = nameParts.slice(1).join(' ') || ''
    setFormData(prev => ({
      ...prev,
      ...(prev.email === '' && currentUser.email ? { email: currentUser.email } : {}),
      ...(prev.firstName === '' && firstName ? { firstName } : {}),
      ...(prev.lastName === '' && lastName ? { lastName } : {}),
      ...(prev.phone === '+61 ' || prev.phone === '' ? { phone: (currentUser.phone && currentUser.phone.trim()) ? (currentUser.phone.startsWith('+') || currentUser.phone.startsWith('0') ? currentUser.phone : `+61 ${currentUser.phone.replace(/^61/, '')}`) : prev.phone } : {}),
    }))
  }, [isLoggedIn, currentUser])

  // DEFINE ALL HELPER FUNCTIONS FIRST, IN DEPENDENCY ORDER
  
  const calculateSubtotal = (): number => {
    if (!cart || cart.length === 0) {
      return 0
    }
    
    const result = cart.reduce((total, item) => {
      const quantity = typeof item.quantity === 'number' && !isNaN(item.quantity) && item.quantity > 0
        ? item.quantity 
        : 0
      const product = products.find((row) => row.id === item.product.id) || item.product
      const unitPrice = getStorefrontLineUnitPrice(product, item.customizations)
      return total + unitPrice * quantity
    }, 0)
    
    console.log('💰 Subtotal 계산:', {
      cartLength: cart.length,
      result,
      cartItems: cart.map(item => ({
        name: item.product.name,
        price: item.product.price,
        quantity: item.quantity,
        customizations: item.customizations
      }))
    })
    
    return result
  }

  // 카테고리별 할인 계산용 cartItems (커스터마이징 비용 포함 + 카테고리 정규화)
  const buildCartItemsForDiscount = () => {
    const normalizeCategory = (raw?: string, product?: any) => {
      // isHotGoods 플래그 우선
      if (product && (product as any).isHotGoods) return 'HotGoods'
      const lower = (raw || '').toLowerCase()
      if (lower.includes('market s') || lower.includes('market-s') || lower === 'markets') return 'HotGoods'
      if (lower.includes('phone case') || lower.includes('phone-case') || lower.includes('phonecase') || lower.includes('phone cases')) return 'HotGoods'
      if (lower.includes('sticker')) return 'Stickers'
      if (lower.includes('stamp')) return 'Stamps'
      if (lower.includes('hotgoods') || lower.includes('hot goods') || lower.includes('hot-goods') || lower === 'hot') return 'HotGoods'
      return raw || 'Other'
    }

    return cart && cart.length > 0 ? cart.map(item => {
      const quantityNum = typeof item.quantity === 'number'
        ? item.quantity
        : parseFloat((item.quantity as any) ?? '0')
      const safeQty = !isNaN(quantityNum) && isFinite(quantityNum) && quantityNum > 0 ? quantityNum : 0
      const live = products.find((row) => row.id === item.product.id) || item.product
      const unitPrice = getStorefrontLineUnitPrice(live, item.customizations)
      const lineTotal = unitPrice * safeQty
      const categoryRaw =
        (item.product as any)?.category ||
        (item.product as any)?.categoryName ||
        (item.product as any)?.productCategory ||
        (item.product as any)?.type ||
        ''
      return {
        productId: item.product.id,
        category: normalizeCategory(categoryRaw, item.product),
        price: lineTotal
      }
    }) : []
  }

  const hasVipFreeShipping = (subtotal: number) => {
    if (!vipMember || !currentUser || currentUser.currentGrade === undefined) return false
    const vipBenefit = getVIPGradeBenefitForCheckout(
      currentUser.currentGrade,
      subtotal,
      buildCartItemsForDiscount()
    )
    return Boolean(vipBenefit?.freeShipping)
  }

  // Includes the VIP benefit. Do not override this price elsewhere in checkout.
  const getShippingPrice = (option: ShippingOption | null) => {
    if (!option) return 0
    const subtotal = calculateSubtotal()

    // Same helper as cart + server applyServerShippingToDraft (avoids checkout mismatch).
    return computeChargedShippingPrice(
      option,
      subtotal,
      freeShippingSettings,
      hasVipFreeShipping(subtotal),
      chargedShippingContextForCart(shippingRequirement.requiresParcel, allShippingOptions)
    )
  }

  /** Explains a partly covered upgrade price. Empty when the price is free or full. */
  const getShippingUpgradeNote = (option: ShippingOption | null) => {
    if (!option) return ''
    const charged = getShippingPrice(option)
    if (!(charged > 0 && charged < Number(option.price))) return ''
    if (hasVipFreeShipping(calculateSubtotal())) {
      return 'Upgrade: your VIP free shipping covers regular tracked delivery, so you pay only the difference.'
    }
    return isExpressPostShippingOption(option)
      ? 'Express Post is an upgrade. Free shipping covers regular tracked delivery; you pay the Express difference.'
      : ''
  }

  const calculateTotal = (): number => {
    const subtotal = calculateSubtotal()
    const shipping = getShippingPrice(selectedShipping)
    const cartItemsForDiscount = buildCartItemsForDiscount()
    // 스토어가 아직 하이드레이션되지 않았다면 할인 계산을 건너뛰고 이후 리렌더에서 반영
    if (_hasHydrated === false) {
      const paymentOption = getPaymentOptionByType(paymentMethod as 'card' | 'paypal' | 'bank' | 'cash' | 'stripe')
      return subtotal + shipping + (getPaymentFee(paymentOption, subtotal) || 0)
    }
    
    // VIP 등급 할인 계산
    let vipDiscount = 0
    
    // 디버깅: currentUser 상태 확인
    console.log('🔍 calculateTotal - currentUser 상태:', {
      currentUser: currentUser ? {
        id: currentUser.id,
        email: currentUser.email,
        name: currentUser.name,
        currentGrade: currentUser.currentGrade,
        totalSalesAmount: currentUser.totalSalesAmount
      } : 'null',
      isLoggedIn,
      hasGrade: currentUser?.currentGrade !== undefined
    })
    if (vipMember && currentUser && currentUser.currentGrade !== undefined) {
      const gradeCode = currentUser.currentGrade
      
      // 디버깅: vipGradeBenefits 상태 확인
      let storeVipBenefits: any[] = []
      try {
        const storeState = useContentStore.getState() as any
        storeVipBenefits = storeState.vipGradeBenefits || []
        console.log('🔍 calculateTotal - vipGradeBenefits 상태:', {
          totalBenefits: storeVipBenefits.length || 0,
          activeBenefits: storeVipBenefits.filter((b: any) => b.isActive).length || 0,
          benefitsForGrade: storeVipBenefits.filter((b: any) => b.gradeCode === gradeCode && b.isActive).length || 0
        })
      } catch (e) {
        console.error('❌ vipGradeBenefits 접근 오류:', e)
      }
      
    const vipBenefit = getVIPGradeBenefitForCheckout(gradeCode, subtotal, cartItemsForDiscount)
      
      // 디버깅: calculateTotal 함수에서 VIP 할인 확인
      const gradeNames = ['Basic', 'Silver', 'Gold', 'Black', 'VVIP']
      const gradeName = gradeNames[gradeCode] || `Grade ${gradeCode}`
      
      if (vipBenefit) {
        vipDiscount = vipBenefit.discount
        console.log(`✅ calculateTotal - ${gradeName} 등급 할인 적용:`, {
          gradeCode,
          gradeName,
          subtotal: `$${subtotal.toFixed(2)}`,
          discount: `$${vipDiscount.toFixed(2)}`,
          freeShipping: vipBenefit.freeShipping,
          baseDiscountPercentage: vipBenefit.benefit?.baseDiscountPercentage,
          categoryDiscounts: vipBenefit.benefit?.categoryDiscounts,
          maxDiscountAmount: vipBenefit.benefit?.maxDiscountAmount
        })
      } else {
        // 혜택을 찾았지만 null이 반환된 경우, 원인 확인
        const foundBenefit = storeVipBenefits.find((b: any) => b.gradeCode === gradeCode && b.isActive)
        
        // minPurchaseAmount 체크 실패인지 확인
        const minPurchaseAmountFailed = foundBenefit?.minPurchaseAmount && 
          foundBenefit.minPurchaseAmount > 0 && 
          subtotal < foundBenefit.minPurchaseAmount
        
        if (minPurchaseAmountFailed) {
          // minPurchaseAmount 미달인 경우 - 에러가 아닌 정보성 로그
          console.log(`ℹ️ calculateTotal - ${gradeName} 등급 혜택: 최소 구매 금액 미달`, {
            gradeCode,
            gradeName,
            subtotal: `$${subtotal.toFixed(2)}`,
            minPurchaseAmount: `$${foundBenefit.minPurchaseAmount.toFixed(2)}`,
            required: `$${(foundBenefit.minPurchaseAmount - subtotal).toFixed(2)} 더 필요`,
            message: 'This is expected behavior when subtotal is below minimum purchase amount'
          })
        } else {
          // 다른 원인인 경우에만 에러 로그
          console.error(`❌ calculateTotal - ${gradeName} 등급 혜택 없음:`, {
            gradeCode,
            gradeName,
            subtotal: `$${subtotal.toFixed(2)}`,
            reason: 'getVIPGradeBenefitForCheckout returned null',
            storeVipBenefitsCount: storeVipBenefits.length || 0,
            activeBenefitsForGrade: storeVipBenefits.filter((b: any) => b.gradeCode === gradeCode && b.isActive).length || 0,
            foundBenefit: foundBenefit ? {
              id: foundBenefit.id,
              minPurchaseAmount: foundBenefit.minPurchaseAmount ? `$${foundBenefit.minPurchaseAmount.toFixed(2)}` : '없음',
              baseDiscountPercentage: foundBenefit.baseDiscountPercentage,
              isActive: foundBenefit.isActive,
              minPurchaseAmountCheck: foundBenefit.minPurchaseAmount ? (subtotal >= foundBenefit.minPurchaseAmount ? '통과' : `실패 (${(foundBenefit.minPurchaseAmount - subtotal).toFixed(2)} 부족)`) : '조건 없음'
            } : '혜택 없음'
          })
        }
      }
    } else {
      console.warn('⚠️ calculateTotal - currentUser 또는 currentGrade 없음:', {
        hasCurrentUser: !!currentUser,
        currentGrade: currentUser?.currentGrade,
        isLoggedIn
      })
    }
    
    // 프로모션 코드 할인
    const promoDiscount = appliedPromoCode ? appliedPromoCode.discount : 0
    
    // 중복 할인 허용 여부 확인
    let totalDiscount = 0
    if (vipDiscount > 0 && promoDiscount > 0) {
      // VIP 혜택과 프로모션 코드의 중복 허용 여부 확인
      const vipBenefit = vipMember && currentUser && currentUser.currentGrade !== undefined
        ? getVIPGradeBenefitForCheckout(currentUser.currentGrade, subtotal, buildCartItemsForDiscount())
        : null
      
      // 프로모션 코드 정보 가져오기
      const promoCodeInfo = appliedPromoCode 
        ? (appliedGamePromo?.code === appliedPromoCode.code
            ? appliedGamePromo
            : useContentStore.getState().promoCodes.find((pc: any) => pc.code === appliedPromoCode.code))
        : null
      
      // 둘 다 중복 허용이 true일 때만 합산, 아니면 더 큰 할인만 적용
      const vipAllowsStacking = vipBenefit?.benefit?.allowPromoCodeStacking !== false // 기본값: true
      const promoAllowsStacking = promoCodeInfo?.allowVIPStacking !== false // 기본값: true
      
      if (vipAllowsStacking && promoAllowsStacking) {
        // 중복 허용: 두 할인 합산
        totalDiscount = Math.min(vipDiscount + promoDiscount, subtotal)
      } else {
        // 중복 비허용: 더 큰 할인만 적용
        totalDiscount = Math.max(vipDiscount, promoDiscount)
      }
    } else {
      // 하나만 적용되는 경우
      totalDiscount = Math.min(vipDiscount + promoDiscount, subtotal)
    }
    
    const selectedPaymentOption = paymentOptions.find(opt => opt.type === paymentMethod)
    const paymentFee = selectedPaymentOption ? getPaymentFee(selectedPaymentOption, subtotal) : 0
    
    // 최종 계산 로그
    const finalTotal = Math.max(0, subtotal + shipping - totalDiscount + paymentFee)
    console.log('💰 calculateTotal - 최종 계산:', {
      subtotal: `$${subtotal.toFixed(2)}`,
      shipping: `$${shipping.toFixed(2)}`,
      vipDiscount: `$${vipDiscount.toFixed(2)}`,
      promoDiscount: `$${promoDiscount.toFixed(2)}`,
      totalDiscount: `$${totalDiscount.toFixed(2)}`,
      paymentFee: `$${paymentFee.toFixed(2)}`,
      finalTotal: `$${finalTotal.toFixed(2)}`
    })
    
    // GST is included in subtotal; do not add tax again
    return finalTotal
  }

  // 프로모션 코드 적용 함수
  const resolveAppliedPromoDetails = (code: string) => {
    if (appliedGamePromo && appliedGamePromo.code === code) return appliedGamePromo
    return getPromoCodeByCode(code)
  }

  const handleApplyPromoCode = async () => {
    if (!promoCodeInput.trim()) {
      setPromoCodeError('Please enter a promo code')
      return
    }

    const subtotal = calculateSubtotal()
    const cartItems = cart && cart.length > 0 ? cart.map(item => {
      const source = products.find((product) => product.id === item.product.id) || item.product
      const quantity = typeof item.quantity === 'number' && !isNaN(item.quantity) && item.quantity > 0
        ? item.quantity
        : 0
      const unitPrice = getStorefrontLineUnitPrice(source, item.customizations)
      return {
        productId: source.id,
        category: (source as { category?: string }).category,
        isHotGoods: Boolean((source as { isHotGoods?: boolean }).isHotGoods),
        price: Number((unitPrice * quantity).toFixed(2)),
      }
    }) : []
    // 코드 정규화: 공백 제거 및 대문자 변환
    const normalizedCode = promoCodeInput.trim().toUpperCase()
    
    const validation = validatePromoCode(
      normalizedCode,
      subtotal,
      cartItems,
      vipMember ? currentUser?.id : undefined,
      orders,
      (vipMember ? currentUser?.email : formData.email) || formData.email,
      (vipMember ? currentUser?.phone : formData.phone) || formData.phone
    )
    
    if (!validation.valid) {
      if (validation.error === 'Promo code not found' && isGameLevel5PromoCode(normalizedCode)) {
        try {
          const lookup = async () => {
            const res = await fetch(`/api/game/promo-lookup?code=${encodeURIComponent(normalizedCode)}`)
            const data = await res.json().catch(() => ({}))
            return { res, data }
          }
          let { res, data } = await lookup()
          if (!res.ok || !data?.ok || !data.promo) {
            await new Promise((resolve) => setTimeout(resolve, 800))
            ;({ res, data } = await lookup())
          }
          if (!res.ok || !data?.ok || !data.promo) {
            setPromoCodeError('Promo code not found')
            return
          }
          const gamePromo = data.promo as GamePromoCheckoutRecord
          const usage = orders.filter((order) =>
            String(order?.promoCode || '').toUpperCase() === normalizedCode &&
            order?.status !== 'cancelled'
          ).length
          const gameValidation = validatePromoCodeForCheckout(gamePromo, subtotal, cartItems, usage)
          if (!gameValidation.valid) {
            setPromoCodeError(gameValidation.error || 'Invalid promo code')
            return
          }
          const discount = computePromoDiscountForCart(gamePromo, subtotal, cartItems)
          setAppliedGamePromo(gamePromo)
          setAppliedPromoCode({ code: normalizedCode, discount })
          setPromoCodeError(null)
          setPromoCodeInput('')
          return
        } catch {
          setPromoCodeError('Promo code not found')
          return
        }
      }
      setPromoCodeError(validation.error || 'Invalid promo code')
      return
    }

    // 검증이 통과했으므로 할인 계산
    if (!validation.promoCode) {
      setPromoCodeError('Promo code validation failed')
      return
    }

    const promoCode = validation.promoCode
    const discount = computePromoDiscountForCart(promoCode, subtotal, cartItems)

    console.log('💰 Discount calculated:', {
      discount,
      discountType: promoCode.discountType,
      discountValue: promoCode.discountValue,
      subtotal
    })

    // 할인 적용
    setAppliedGamePromo(null)
    setAppliedPromoCode({ code: normalizedCode, discount })
    setPromoCodeError(null)
    setPromoCodeInput('')
    
    console.log('✅ Promo code applied successfully')
  }

  // 프로모션 코드 제거 함수
  const handleRemovePromoCode = () => {
    setAppliedPromoCode(null)
    setAppliedGamePromo(null)
    setPromoCodeError(null)
    setPromoCodeInput('')
  }

  // ALL HOOKS MUST BE CALLED AFTER FUNCTIONS THEY DEPEND ON
  // Wait for cart + auth persist before redirecting — otherwise a pre-hydrate
  // empty cart sends customize→Checkout customers to “Your cart is empty”.
  useEffect(() => {
    let cancelled = false
    const run = () => {
      if (cancelled) return
      let authReady = true
      try {
        authReady = Boolean(useUserAuth.persist?.hasHydrated?.())
      } catch {
        authReady = true
      }
      if (!authReady || !storeHydrated) return

      if (isDemo) {
        setCheckoutNotice({ type: 'info', message: 'Demo accounts cannot make purchases. Please create a real account.' })
        router.push('/login')
        return
      }
      if (!skipEmptyCartRedirect && cart.length === 0) {
        router.push('/cart')
      }
    }
    run()
    // Auth may finish after first paint
    const unsub = useUserAuth.persist?.onFinishHydration?.(() => run())
    return () => {
      cancelled = true
      unsub?.()
    }
  }, [cart, router, skipEmptyCartRedirect, storeHydrated, isDemo])

  // VIP Grade Benefits/Criteria 변경 감지 및 실시간 반영
  useEffect(() => {
    const handleContentStoreUpdate = (event: Event) => {
      const customEvent = event as CustomEvent
      if (customEvent.detail?.type === 'vipGradeBenefits' || customEvent.detail?.type === 'vipGradeConfigs') {
        console.log('🔄 Checkout: VIP Grade 설정 변경 감지, 할인 정보 새로고침')
        // 강제 리렌더링을 위해 상태 업데이트 (실제로는 calculateTotal이 최신 상태를 사용하므로 자동 반영됨)
        // 하지만 UI 업데이트를 보장하기 위해 빈 상태 업데이트
        setFormData(prev => ({ ...prev }))
      }
    }

    if (typeof window === 'undefined') return
    
    window.addEventListener('content-store-updated', handleContentStoreUpdate)
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('content-store-updated', handleContentStoreUpdate)
      }
    }
  }, [])

  // Ensure selected payment method still exists after CMS updates.
  useEffect(() => {
    const exists = paymentOptions.some((opt) => opt.type === paymentMethod)
    if (!exists) {
      setPaymentMethod(defaultPaymentOption?.type || 'stripe')
    }
  }, [cart, paymentMethod, paymentOptions, defaultPaymentOption])

  // 결제 방법 변경
  const handlePaymentMethodChange = (method: string) => {
    setPaymentMethod(method)
  }

  // 장바구니가 비어있으면 로딩 표시 (hydrate 전이면 빈 카트로 오판하지 않음)
  if (!storeHydrated || !hasCartItems) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <div className="text-center">
            <div className="w-24 h-24 bg-gray-200 rounded-full flex items-center justify-center mx-auto mb-6">
              <div className="w-8 h-8 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"></div>
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-4">
              {!storeHydrated
                ? 'Loading your cart…'
                : t('checkout.redirectingToCart')}
            </h2>
          </div>
        </div>
      </div>
    )
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    let formattedValue = value

    // 전화번호 필드 (+61 + 숫자만, 국가코드만으로는 유효하지 않음)
    if (name === 'phone') {
      const digitsOnly = value.replace(/\D/g, '')
      let national = digitsOnly
      if (national.startsWith('61')) {
        national = national.slice(2)
      }
      if (national.startsWith('0')) {
        national = national.slice(1)
      }
      national = national.slice(0, 9)
      formattedValue = national.length > 0 ? `+61 ${national}` : '+61 '
    }

    // 우편번호 숫자만 입력
    if (name === 'postalCode') {
      formattedValue = value.replace(/\D/g, '').slice(0, 5)
    }

    setFormData(prev => ({
      ...prev,
      [name]: formattedValue
    }))
  }

  // 주소가 변경될 때 Mansfield 지역 확인 및 자동 배송 옵션 설정
  const handleAddressChange = (newAddressData: AddressData) => {
    setAddressData(newAddressData)
  }

  const buildOrderPayload = (mode: 'default' | 'stripe'): Omit<OrderRecord, 'id' | 'createdAtIso'> => {
    if (!selectedShipping) {
      throw new Error('Please select a shipping option.')
    }

    const effectivePaymentType = mode === 'stripe' ? 'stripe' : paymentMethod

    const items = cart.map(item => {
      const storeProduct = products.find(p => p.id === item.product.id)
      const sourceProduct = storeProduct ?? item.product
      const stockQuantity =
        typeof (storeProduct as any)?.stockQuantity === 'number'
          ? Math.max(0, (storeProduct as any).stockQuantity)
          : undefined
      const safetyStock =
        typeof (storeProduct as any)?.safetyStock === 'number'
          ? Math.max(0, (storeProduct as any).safetyStock)
          : undefined
      const incomingStock =
        typeof (storeProduct as any)?.incomingStock === 'number'
          ? Math.max(0, (storeProduct as any).incomingStock)
          : undefined
      const remainingStock =
        typeof stockQuantity === 'number'
          ? Math.max(0, stockQuantity - item.quantity)
          : undefined

      const { unitPrice: unitPriceInclOptions, baseUnitPrice, customizationSurchargePerUnit } =
        getStorefrontLinePriceBreakdown(sourceProduct, item.customizations)
      const preorderSnap = buildOrderItemPreorderSnapshot(sourceProduct)

      return {
        productId: sourceProduct.id,
        name: sourceProduct.name,
        price: unitPriceInclOptions,
        baseUnitPrice,
        customizationSurchargePerUnit,
        image: sourceProduct.image,
        quantity: item.quantity,
        customizations: item.customizations,
        category: (sourceProduct as any).category,
        subcategory: (sourceProduct as any).subcategory,
        isHotGoods: Boolean((sourceProduct as any).isHotGoods),
        shippingClass: (sourceProduct as any).shippingClass,
        shippingWeightGrams: (sourceProduct as any).shippingWeightGrams,
        shippingThicknessMm: (sourceProduct as any).shippingThicknessMm,
        brand: (sourceProduct as any).brand,
        size: (sourceProduct as any).size,
        color: (sourceProduct as any).color,
        type: (sourceProduct as any).type,
        spfLevel: (sourceProduct as any).spfLevel,
        isNew: (sourceProduct as any).isNew,
        isBestSeller: (sourceProduct as any).isBestSeller,
        isPopular: (sourceProduct as any).isPopular,
        inStock: (sourceProduct as any).inStock,
        features: (sourceProduct as any).features,
        bundleItems: Array.isArray((sourceProduct as any).bundleItems)
          ? (sourceProduct as any).bundleItems.map((bundleItem: any) => ({ ...bundleItem }))
          : undefined,
        isBundle: Boolean((sourceProduct as any).isBundle),
        stockQuantityAtOrder: stockQuantity,
        remainingStock,
        safetyStock,
        incomingStock,
        ...preorderSnap,
      }
    })

    const subtotalNow = calculateSubtotal()
    const shippingNow = getShippingPrice(selectedShipping)

    const selectedPaymentOptionForStatus = paymentOptions.find(opt => opt.type === effectivePaymentType)
    // Bank transfer is never "paid" at checkout — admin must confirm the deposit first.
    // (Do not tie this to `requiresAuth`; admins sometimes enable that flag for bank, which wrongly stored orders as paid.)
    const paymentStatus: 'paid' | 'pending' =
      mode === 'stripe'
        ? 'paid'
        : effectivePaymentType === 'bank'
          ? 'pending'
          : selectedPaymentOptionForStatus?.requiresAuth
            ? 'paid'
            : 'pending'

    const shippingSnapshot = buildOrderShippingSnapshot(selectedShipping, shippingNow)

    let vipDiscount = 0
    let vipGradeCode: number | undefined = undefined
    let vipGradeName: string | undefined = undefined
    if (vipMember && currentUser && currentUser.currentGrade !== undefined) {
      vipGradeCode = currentUser.currentGrade
      const cartItemsForDiscount = buildCartItemsForDiscount()
      const vipBenefit = getVIPGradeBenefitForCheckout(vipGradeCode, subtotalNow, cartItemsForDiscount)

      const gradeNames = ['Basic', 'Silver', 'Gold', 'Black', 'VVIP']
      const gradeName = gradeNames[vipGradeCode] || `Grade ${vipGradeCode}`

      if (vipBenefit && vipBenefit.discount > 0) {
        vipDiscount = vipBenefit.discount
        const gradeInfo = getGradeInfo(vipGradeCode)
        vipGradeName = gradeInfo?.nameEn || gradeName

        console.log(`📦 주문 생성 - ${gradeName} 등급 할인 적용:`, {
          gradeCode: vipGradeCode,
          gradeName: vipGradeName,
          subtotal: `$${subtotalNow.toFixed(2)}`,
          discount: `$${vipDiscount.toFixed(2)}`,
          freeShipping: vipBenefit.freeShipping
        })
      } else {
        console.log(`ℹ️ 주문 생성 - ${gradeName} 등급 할인 없음:`, {
          gradeCode: vipGradeCode,
          gradeName,
          subtotal: `$${subtotalNow.toFixed(2)}`,
          reason: !vipBenefit ? '혜택을 찾을 수 없음' : '할인 금액이 0'
        })
      }
    }

    const promoDiscount = appliedPromoCode ? appliedPromoCode.discount : 0

    let totalDiscount = 0
    if (vipDiscount > 0 && promoDiscount > 0) {
      const vipBenefit = vipGradeCode !== undefined
        ? getVIPGradeBenefitForCheckout(vipGradeCode, subtotalNow, buildCartItemsForDiscount())
        : null

      const promoCodeInfo = appliedPromoCode
        ? resolveAppliedPromoDetails(appliedPromoCode.code)
        : null

      const vipAllowsStacking = vipBenefit?.benefit?.allowPromoCodeStacking !== false
      const promoAllowsStacking = promoCodeInfo?.allowVIPStacking !== false

      if (vipAllowsStacking && promoAllowsStacking) {
        totalDiscount = Math.min(vipDiscount + promoDiscount, subtotalNow)
      } else {
        totalDiscount = Math.max(vipDiscount, promoDiscount)
      }
    } else {
      totalDiscount = Math.min(vipDiscount + promoDiscount, subtotalNow)
    }

    const selectedPaymentOptionResolved = paymentOptions.find(opt => opt.type === effectivePaymentType)
    const paymentFee = selectedPaymentOptionResolved ? getPaymentFee(selectedPaymentOptionResolved, subtotalNow) : 0
    const finalTotal = Math.max(0, subtotalNow + shippingNow - totalDiscount + paymentFee)

    return {
      items,
      hasPreorderItems: orderHasPreorderItems(items),
      subtotal: Number(subtotalNow.toFixed(2)),
      paymentFee: Number(paymentFee.toFixed(2)),
      discount: Number(totalDiscount.toFixed(2)),
      vipDiscount: vipDiscount > 0 ? Number(vipDiscount.toFixed(2)) : undefined,
      vipGradeCode: vipGradeCode,
      vipGradeName: vipGradeName,
      promoCode: appliedPromoCode ? appliedPromoCode.code : undefined,
      promoDiscount: promoDiscount > 0 ? Number(promoDiscount.toFixed(2)) : undefined,
      total: Number(finalTotal.toFixed(2)),
      ...shippingSnapshot,
      paymentMethod: effectivePaymentType as OrderRecord['paymentMethod'],
      paymentMethodName: selectedPaymentOptionResolved ? selectedPaymentOptionResolved.name : effectivePaymentType,
      status: paymentStatus,
      customer: {
        name: `${formData.firstName} ${formData.lastName}`.trim(),
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        phone: formData.phone,
      },
      address: {
        streetAddress: addressData.streetAddress,
        suburb: addressData.suburb,
        state: addressData.state,
        postcode: addressData.postcode,
        country: addressData.country,
        asSingleLine: [addressData.streetAddress, [addressData.suburb, addressData.state, addressData.postcode, addressData.country].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      },
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsProcessing(true)
    setCheckoutNotice(null)

    try {
      if (isDemo) {
        throw new Error('Demo accounts cannot make purchases. Please create a real account.')
      }

      if (cart.length === 0) {
        throw new Error(t('checkout.cartEmpty') || 'Your cart is empty. Please add items before checkout.')
      }

      if (
        !formData.firstName ||
        !formData.lastName ||
        !formData.email ||
        !addressData.streetAddress ||
        !addressData.suburb ||
        !addressData.state ||
        !addressData.postcode
      ) {
        throw new Error(t('checkout.requiredFields'))
      }

      if (!isValidAuPhone(formData.phone)) {
        throw new Error(t('checkout.phoneInvalid'))
      }

      const selectedPaymentOption = paymentOptions.find(opt => opt.type === paymentMethod)
      if (!selectedPaymentOption) {
        throw new Error('Selected payment option is currently unavailable. Please try again shortly.')
      }

      if (selectedPaymentOption) {
        const subtotal = calculateSubtotal()
        if (selectedPaymentOption.minOrderAmount && subtotal < selectedPaymentOption.minOrderAmount) {
          throw new Error(`Minimum order amount of $${selectedPaymentOption.minOrderAmount} required for ${selectedPaymentOption.name}`)
        }
        if (selectedPaymentOption.maxOrderAmount && subtotal > selectedPaymentOption.maxOrderAmount) {
          throw new Error(`Maximum order amount of $${selectedPaymentOption.maxOrderAmount} for ${selectedPaymentOption.name}`)
        }
      }

      const latestClosedPreorder = cart.filter((item) => {
        const source = products.find((p) => p.id === item.product.id) || item.product
        return isMarketSPreorderClosed(source)
      })
      if (latestClosedPreorder.length > 0) {
        setCheckoutNotice({
          type: 'error',
          message: MARKET_S_PREORDER_CLOSED_CART_NOTE,
        })
        router.push('/cart')
        return
      }

      const latestStockIssues = cart.filter(item => item.quantity > getAvailableStock(item.product.id))
      if (latestStockIssues.length > 0) {
        setCheckoutNotice({
          type: 'error',
          message: 'Some items are no longer available in the requested quantity. Please adjust your cart and try again.',
        })
        router.push('/cart')
        return
      }

      if (cartHasMarketS && !marketSHygieneAck) {
        throw new Error('Please confirm the Market S personal-care notice before placing your order.')
      }

      if (cartHasPreorder && !preorderAck) {
        throw new Error('Please confirm the pre-order shipping notice before placing your order.')
      }

      if (paymentMethod === 'bank') {
        const orderData = buildOrderPayload('default')
        const res = await fetch('/api/orders/checkout-bank', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ orderDraft: orderData }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.order) {
          setCheckoutNotice({
            type: 'error',
            message:
              typeof data.error === 'string'
                ? data.error
                : 'Could not place your bank transfer order. Please try again.',
          })
          return
        }
        setSkipEmptyCartRedirect(true)
        mergeOrdersFromServer([data.order])
        clearCart(true)

        // Manual bank checkout also consumes promo usage count (parity with Stripe success flow).
        if (data.order?.promoCode) {
          const matchedPromo = getPromoCodeByCode(String(data.order.promoCode))
          if (matchedPromo?.id) {
            incrementPromoCodeUsage(matchedPromo.id)
          }
        }

        // Await customer confirmation after order is saved — never roll back the order on email failure.
        try {
          const { sendGuestCheckoutEmailsAction } = await import('@/app/actions/emails')
          const placed = data.order as OrderRecord
          const r = await sendGuestCheckoutEmailsAction(JSON.stringify(placed))
          if (r.ok) {
            const sentAt = new Date().toISOString()
            mergeOrdersFromServer([
              {
                ...placed,
                emailConfirmation: {
                  sent: true,
                  sentAt,
                  status: 'sent' as const,
                  attempts: 1,
                  lastAttempt: sentAt,
                },
              },
            ])
          }
        } catch {
          /* non-fatal — order already placed */
        }

        setCheckoutNotice({
          type: 'success',
          message: 'Order placed. Please complete your bank transfer using the account details above.',
        })
        router.push(`/orders/${encodeURIComponent(String(data.order.id))}`)
        return
      }

      const orderData = buildOrderPayload('stripe')
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderDraft: orderData }),
      })
      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        setCheckoutNotice({
          type: 'error',
          message: typeof data.error === 'string' ? data.error : 'Could not start Stripe checkout. Please try again.',
        })
        return
      }

      if (typeof data.url === 'string' && data.url) {
        window.location.href = data.url
        return
      }

      setCheckoutNotice({
        type: 'error',
        message: 'Checkout session was created, but no redirect URL was returned. Please try again.',
      })
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Checkout failed. Please try again.'
      setCheckoutNotice({ type: 'error', message: errorMessage })
    } finally {
      setIsProcessing(false)
    }
  }

  const subtotal: number = calculateSubtotal()
  const shipping: number = getShippingPrice(selectedShipping)
  const total: number = calculateTotal()
  const selectedPaymentOptionForGst = paymentOptions.find(opt => opt.type === paymentMethod)
  const paymentFeeForGst = selectedPaymentOptionForGst
    ? getPaymentFee(selectedPaymentOptionForGst, subtotal)
    : 0
  // Discount applies to goods only. Infer it from the same payable total checkout already uses.
  const merchandiseDiscountForGst = Math.max(0, subtotal + shipping + paymentFeeForGst - total)
  // GST is included in merchandise after discounts; shipping/fees stay out. Display only.
  const gstIncludedLabel: string = formatGstIncludedOnMerchandise(subtotal, merchandiseDiscountForGst)

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-purple-50">
      <Header />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="mb-12">
          <div className="flex items-center space-x-4 mb-6">
            <Link href="/cart" className="group flex items-center space-x-2 text-slate-600 hover:text-purple-700 transition-colors duration-300">
              <ArrowLeft size={20} className="group-hover:-translate-x-1 transition-transform duration-300" />
              <span className="font-medium">{t('checkout.backToCart')}</span>
            </Link>
          </div>
          <div className="text-center">
            <h1 className="text-4xl lg:text-5xl font-light text-slate-900 tracking-wide mb-4">{t('checkout.title')}</h1>
            <div className="w-24 h-1 bg-gradient-to-r from-purple-600 to-pink-600 mx-auto rounded-full"></div>
            {!isLoggedIn && (
              <p className="mt-4 text-sm text-slate-600">
                Checking out as a guest. VIP discounts and free shipping apply after you{' '}
                <Link href="/login?next=%2Fcheckout" className="font-medium text-purple-700 hover:underline">
                  sign in
                </Link>
                .
              </p>
            )}
          </div>
        </div>

        {closedPreorderItems.length > 0 && (
          <div className="mb-8 p-4 rounded-xl border border-stone-300 bg-stone-50 text-stone-800">
            {MARKET_S_PREORDER_CLOSED_CART_NOTE}{' '}
            <Link href="/cart" className="underline font-medium">
              Return to cart
            </Link>
            .
          </div>
        )}

        {insufficientItems.length > 0 && closedPreorderItems.length === 0 && (
          <div className="mb-8 p-4 rounded-xl border border-red-200 bg-red-50 text-red-700">
            Some items exceed available stock. Please{' '}
            <Link href="/cart" className="underline font-medium">
              return to your cart
            </Link>{' '}
            to adjust quantities before completing checkout.
          </div>
        )}

        {checkoutNotice && (
          <div
            role="status"
            className={`mb-8 rounded-xl border px-4 py-3 text-sm ${
              checkoutNotice.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : checkoutNotice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-blue-200 bg-blue-50 text-blue-700'
            }`}
          >
            {checkoutNotice.message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid lg:grid-cols-3 gap-8">
          {/* 배송 정보 */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/50 p-8 hover:shadow-xl transition-all duration-300">
              <div className="flex items-center space-x-3 mb-8">
                <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                  <span className="text-white font-bold text-sm">1</span>
                </div>
                <h2 className="text-2xl font-light text-slate-800 tracking-wide">{t('checkout.shippingInfo')}</h2>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="group">
                  <label className="block text-sm font-medium text-slate-700 mb-3 group-focus-within:text-purple-600 transition-colors">
                    First Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="firstName"
                    value={formData.firstName}
                    onChange={handleInputChange}
                    required
                    className="w-full px-5 py-4 border border-slate-200 rounded-xl bg-slate-50/50 focus:ring-2 focus:ring-purple-500 focus:border-purple-500 focus:bg-white transition-all duration-300 placeholder-slate-400"
                    placeholder="Given name"
                  />
                </div>

                <div className="group">
                  <label className="block text-sm font-medium text-slate-700 mb-3 group-focus-within:text-purple-600 transition-colors">
                    Last Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="lastName"
                    value={formData.lastName}
                    onChange={handleInputChange}
                    required
                    className="w-full px-5 py-4 border border-slate-200 rounded-xl bg-slate-50/50 focus:ring-2 focus:ring-purple-500 focus:border-purple-500 focus:bg-white transition-all duration-300 placeholder-slate-400"
                    placeholder="Family name"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('checkout.email')}
                  </label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('checkout.phone')} *
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleInputChange}
                    required
                    maxLength={20}
                    autoComplete="tel"
                    inputMode="tel"
                    aria-describedby="checkout-phone-hint"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    placeholder="+61 412 345 678"
                  />
                  <p id="checkout-phone-hint" className="mt-1.5 text-xs text-gray-500">
                    {t('checkout.phoneHint')}
                  </p>
                </div>

                {/* 호주 주소 입력 컴포넌트 */}
                <div className="md:col-span-2 bg-slate-50/50 rounded-xl p-6 border border-slate-200">
                  <AustralianAddressForm
                    addressData={addressData}
                    onAddressChange={handleAddressChange}
                    required={true}
                    showCountry={true}
                  />
                </div>
              </div>
            </div>

            <FreeShippingProximityNudge
              cart={cart}
              catalog={products}
              merchandiseSubtotal={calculateSubtotal()}
              vipFreeShipping={Boolean(
                vipMember &&
                  currentUser &&
                  currentUser.currentGrade !== undefined &&
                  getVIPGradeBenefitForCheckout(
                    currentUser.currentGrade,
                    calculateSubtotal(),
                    buildCartItemsForDiscount()
                  )?.freeShipping
              )}
              currentChargedShipping={getShippingPrice(selectedShipping)}
              shippingOptions={allShippingOptions}
              configuredDefaultId={configuredDefaultShippingOption?.id}
              keepSelectedOptionId={selectedShipping?.id}
              compact
            />

            {/* 배송 옵션 */}
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/50 p-8 hover:shadow-xl transition-all duration-300">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 bg-gradient-to-r from-green-500 to-teal-600 rounded-full flex items-center justify-center">
                    <span className="text-white font-bold text-sm">2</span>
                  </div>
                  <h2 className="text-2xl font-light text-slate-800 tracking-wide">{t('checkout.shippingOptions')}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowShippingOptions(prev => !prev)}
                  className="w-8 h-8 rounded-full border border-slate-300 text-slate-700 flex items-center justify-center text-xl leading-none hover:border-purple-400 hover:text-purple-500 transition-colors"
                  aria-expanded={showShippingOptions}
                  aria-controls="shipping-options-panel"
                >
                  {showShippingOptions ? '−' : '+'}
                </button>
              </div>

              <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50/80 p-4 text-sm text-blue-950">
                <p className="font-semibold">Choose the delivery service that suits you.</p>
                <ul className="mt-2 space-y-1 text-xs leading-relaxed text-blue-900">
                  <li>
                    {freeTrackedDefault
                      ? 'Free shipping includes regular tracked delivery. Tracked Letter or Parcel Post is selected by default.'
                      : 'Standard Letter is our lowest-cost option and does not include tracking.'}
                  </li>
                  <li>• Choose an option marked “Tracking: Included” if you need delivery tracking.</li>
                  <li>• Insurance is included only when the selected option says “Insurance: Included”.</li>
                  <li>
                    •{' '}
                    {hasVipFreeShipping(calculateSubtotal())
                      ? describeVipFreeShippingForCart({
                          requiresParcel: shippingRequirement.requiresParcel,
                          options: allShippingOptions,
                          subtotal: calculateSubtotal(),
                          freeShipping: freeShippingSettings,
                        })
                      : 'Eligible VIP free-shipping benefits are applied automatically to the price shown.'}
                  </li>
                </ul>
              </div>

              {shippingRequirement.allowUntrackedMaskLetter && (
                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                  <p className="font-semibold">
                    {preferTrackedLetter || freeTrackedDefault
                      ? 'Tracked letter recommended for this cart'
                      : 'Letter options available for this cart'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed">
                    1–3 Market S Single Item packs at 20 mm / 500 g or under can ship as a letter.
                    Extra sticker items can share that letter. Untracked letter is the lowest cost;{' '}
                    {trackedLetterListPrice == null ? (
                      <>Parcel Post includes tracking if you need it. Parcel Post remains available if you prefer a parcel.</>
                    ) : (
                      <>
                        <strong>Tracked Letter</strong>
                        {trackedLetterCheckoutPriceHint(trackedLetterListPrice)} includes tracking — preferred
                        for one higher-value pack (e.g. 1+1 or 3-pack) when not registered as Family
                        Bundle. Two or more of those higher-value packs require Parcel Post. Parcel
                        Post remains available if you prefer a parcel.
                      </>
                    )}
                  </p>
                </div>
              )}

              {shippingRequirement.requiresParcel && (
                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                  <p className="font-semibold">Parcel service required for this cart</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    Letter options are hidden because this order contains parcel-class goods, a
                    Family Bundle, 2+ higher-value Single Item packs, or exceeds the 500 g /
                    20 mm letter limit. Estimated packed weight:{' '}
                    {shippingRequirement.totalWeightGrams} g.
                  </p>
                </div>
              )}

              <div className="space-y-3" id="shipping-options-panel">
                {!showShippingOptions && selectedShipping && (
                  <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-sm">
                    <div className="flex items-center justify-between text-sm text-gray-900">
                      <span className="font-semibold">{selectedShipping.name}</span>
                      <span className="font-semibold text-primary-600">
                        ${getShippingPrice(selectedShipping).toFixed(2)}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">{selectedShipping.description || selectedShipping.deliveryTime}</p>
                    {(selectedShipping.id === 'local-pickup' || selectedShipping.id === 'click-collect-mansfield' || selectedShipping.type === 'pickup') && (
                      <p className="text-xs text-slate-700 mt-1">
                        Pickup hours: Mon–Fri 9am–3pm. Sat–Sun closed. 7 Harvest St, Mansfield QLD 4122.
                      </p>
                    )}
                    {hasVipFreeShipping(calculateSubtotal()) && getShippingUpgradeNote(selectedShipping) && (
                      <p className="text-xs text-amber-800 mt-1">{getShippingUpgradeNote(selectedShipping)}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowShippingOptions(true)}
                      className="mt-3 text-xs font-medium text-purple-600 hover:text-purple-700 transition"
                    >
                      {t('checkout.viewAllShippingOptions') ?? 'View all shipping options'}
                    </button>
                  </div>
                )}

                {showShippingOptions && shippingOptions.map((option) => {
                  const isClickAndCollect =
                    option.id === 'local-pickup' || option.id === 'click-collect-mansfield' || option.type === 'pickup'

                  const isSelected = selectedShipping?.id === option.id

                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        setSelectedShipping(option)
                        setShippingChoiceLocked(true)
                        setShowShippingOptions(false)
                      }}
                      className={`w-full text-left border rounded-xl p-4 transition-all duration-200 ${
                        isSelected
                          ? 'border-purple-500 bg-purple-50/60 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-purple-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4 text-sm">
                        <div className="flex-1 space-y-1">
                          <div className="flex items-center justify-between text-gray-900">
                            <span className="font-semibold">{option.name}</span>
                            <span className="font-semibold text-primary-600">${getShippingPrice(option).toFixed(2)}</span>
                          </div>
                          <p className="text-xs text-gray-500 leading-snug">
                            {option.description || option.deliveryTime}
                          </p>
                          {isClickAndCollect && (
                            <p className="text-xs text-slate-700 leading-snug">
                              Pickup hours: Mon–Fri 9am–3pm. Sat–Sun closed. 7 Harvest St, Mansfield QLD 4122.
                            </p>
                          )}
                          {getShippingUpgradeNote(option) && (
                            <p className="text-xs text-amber-800 leading-snug">
                              {getShippingUpgradeNote(option)}
                            </p>
                          )}
                          {!isClickAndCollect && option.deliveryTime && (
                            <div className="flex flex-wrap gap-3 text-[11px] text-gray-500">
                              <span>
                                {t('checkout.shippingOptionsDetails.deliveryTime')}:{' '}
                                {option.deliveryTime}
                              </span>
                              <span>
                                {t('checkout.shippingOptionsDetails.tracking')}:{' '}
                                {option.tracking
                                  ? t('checkout.shippingOptionsDetails.included')
                                  : t('checkout.shippingOptionsDetails.notIncluded')}
                              </span>
                              <span>
                                {t('checkout.shippingOptionsDetails.insurance')}:{' '}
                                {option.insurance
                                  ? t('checkout.shippingOptionsDetails.included')
                                  : t('checkout.shippingOptionsDetails.notIncluded')}
                              </span>
                            </div>
                          )}
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-purple-600 mt-1" />}
                      </div>
                    </button>
                  )
                })}
              </div>
              {checkoutDispatchNote && (
                <p className="mt-3 text-xs leading-relaxed text-slate-600">
                  {checkoutDispatchNote}
                </p>
              )}
            </div>

{/* 결제 방법 */}
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/50 p-8 hover:shadow-xl transition-all duration-300">
              <div className="flex items-center space-x-3 mb-8">
                <div className="w-8 h-8 bg-gradient-to-r from-purple-500 to-pink-600 rounded-full flex items-center justify-center">
                  <span className="text-white font-bold text-sm">3</span>
                </div>
                <h2 className="text-2xl font-light text-slate-800 tracking-wide">{t('checkout.paymentMethod')}</h2>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {paymentOptions.map((option) => {
                  const subtotal = calculateSubtotal()
                  const isDisabled = Boolean(
                    (option.minOrderAmount && subtotal < option.minOrderAmount) || 
                    (option.maxOrderAmount && subtotal > option.maxOrderAmount)
                  )
                  const limitMessage = isDisabled ? paymentOrderLimitMessage(option, subtotal) : null
                  const isSelected = paymentMethod === option.type
                  const fee = getPaymentFee(option, subtotal)
                  
                  // Get icon component
                  let IconComponent = CreditCard
                  if (option.type === 'stripe') IconComponent = BadgeCheck
                  else if (option.type === 'paypal') IconComponent = Wallet
                  else if (option.type === 'bank') IconComponent = Building2
                  else if (option.type === 'cash') IconComponent = DollarSign
                  
                  return (
                    <label
                      key={option.id}
                      className={`group relative flex items-center space-x-4 p-6 border-2 rounded-xl transition-all duration-300 ${
                        isDisabled
                          ? 'opacity-60 cursor-not-allowed border-gray-200 bg-gray-50'
                          : isSelected
                          ? 'border-purple-500 bg-purple-50/50 shadow-lg cursor-pointer'
                          : 'border-slate-200 bg-white hover:border-purple-300 hover:shadow-md cursor-pointer'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={option.type}
                        checked={isSelected}
                        onChange={() => !isDisabled && handlePaymentMethodChange(option.type)}
                        disabled={isDisabled}
                        className="w-5 h-5 text-purple-600 focus:ring-purple-500"
                      />
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                        isSelected ? 'bg-purple-500 text-white' : 'bg-slate-100 text-slate-600'
                      } transition-all duration-300`}>
                        <IconComponent size={20} />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-800">{option.name}</span>
                          {fee > 0 && (
                            <span className="text-xs text-gray-500">
                              (+${fee.toFixed(2)})
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 mt-1">{option.description}</p>
                        {option.type === 'stripe' && (
                          <div className="mt-3">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-700 shadow-sm">
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                              Secure payment via <span className="font-semibold">Stripe</span>
                            </span>
                          </div>
                        )}
                        {limitMessage && (
                          <p className="text-xs text-red-500 mt-1">
                            {limitMessage}
                          </p>
                        )}
                      </div>
                      {isSelected && (
                        <div className="absolute top-3 right-3 w-3 h-3 bg-purple-500 rounded-full"></div>
                      )}
                    </label>
                  )
                })}
              </div>

              {/* 계좌이체 정보 */}
              {paymentMethod === 'bank' && (() => {
                const bankOption = getPaymentOptionByType('bank')
                const activeBankAccounts = bankOption?.bankAccounts?.filter(acc => acc.isActive) || []
                
                return (
                  <div className="mt-6 space-y-4">
                    <h3 className="text-lg font-semibold text-gray-900">{t('checkout.bankInfo')}</h3>
                    {activeBankAccounts.length > 0 ? (
                      activeBankAccounts.map((account) => (
                        <div key={account.id} className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                          <div className="space-y-2">
                            <div className="flex justify-between">
                              <span className="font-medium">{t('checkout.bankName')}:</span>
                              <span>{account.bankName}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="font-medium">{t('checkout.accountNumber')}:</span>
                              <span>{account.accountNumber}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="font-medium">{t('checkout.accountHolder')}:</span>
                              <span>{account.accountHolder}</span>
                            </div>
                            {account.bsb && (
                              <div className="flex justify-between">
                                <span className="font-medium">{t('checkout.bsb')}:</span>
                                <span>{account.bsb}</span>
                              </div>
                            )}
                            {account.accountType && (
                              <div className="flex justify-between">
                                <span className="font-medium">{t('checkout.accountType')}:</span>
                                <span>{account.accountType}</span>
                              </div>
                            )}
                            {account.swiftCode && (
                              <div className="flex justify-between items-center">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium">SWIFT Code:</span>
                                  <div className="relative group">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveSwiftTooltipAccountId((prev) =>
                                          prev === account.id ? null : account.id
                                        )
                                      }
                                      className="inline-flex"
                                      aria-expanded={activeSwiftTooltipAccountId === account.id}
                                      aria-label="Toggle SWIFT code help"
                                    >
                                      <HelpCircle className="w-4 h-4 text-gray-400 cursor-help" />
                                    </button>
                                    <div
                                      className={`absolute left-0 bottom-full mb-2 w-64 p-3 bg-gray-900 text-white text-xs rounded-lg shadow-xl transition-all duration-200 z-50 ${
                                        activeSwiftTooltipAccountId === account.id
                                          ? 'opacity-100 visible'
                                          : 'opacity-0 invisible group-hover:opacity-100 group-hover:visible'
                                      }`}
                                    >
                                      <div className="font-semibold mb-1">SWIFT Code</div>
                                      <div className="text-gray-300 leading-relaxed">
                                        A unique identifier for international bank transfers. Required when sending money from overseas banks to this account.
                                      </div>
                                      <div className="absolute left-4 top-full w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900"></div>
                                    </div>
                                  </div>
                                </div>
                                <span>{account.swiftCode}</span>
                              </div>
                            )}
                            {account.branchAddress && (
                              <div className="flex justify-between">
                                <span className="font-medium">Branch:</span>
                                <span className="text-right">{account.branchAddress}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                        <p className="text-yellow-800 text-sm">No bank account information available. Please contact support.</p>
                      </div>
                    )}
                    <div className="mt-4">
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('checkout.depositorName')}
                      </label>
                      <input
                        type="text"
                        name="depositorName"
                        value={formData.depositorName}
                        onChange={handleInputChange}
                        required
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      />
                      <p className="text-sm text-gray-500 mt-1">{t('checkout.bankNote')}</p>
                    </div>
                  </div>
                )
              })()}

              {/* 현금결제 정보 */}
              {paymentMethod === 'cash' && (
                <div className="mt-6 space-y-4">
                  <h3 className="text-lg font-semibold text-gray-900">{t('checkout.cashInfo')}</h3>
                  <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                    <p className="text-green-800 mb-2">{t('checkout.cashInstructions')}</p>
                    <p className="text-green-700 text-sm whitespace-pre-line">{t('checkout.cashAdvantages')}</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      {t('checkout.deliveryContact')}
                    </label>
                    <input
                      type="tel"
                      name="deliveryContact"
                      value={formData.deliveryContact}
                      onChange={handleInputChange}
                      placeholder="+61 XXXX XXXX"
                      maxLength={20}
                      required
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 주문 요약 */}
          <div className="space-y-6">
            <div className="bg-white/90 backdrop-blur-sm rounded-2xl shadow-xl border border-white/50 p-8 sticky top-6">
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 bg-gradient-to-r from-emerald-500 to-blue-600 rounded-full flex items-center justify-center">
                    <span className="text-white font-bold text-sm">✓</span>
                  </div>
                  <h2 className="text-2xl font-light text-slate-800 tracking-wide">{t('checkout.orderSummary')}</h2>
                </div>
                <Link
                  href="/benefits"
                  className="text-sm font-semibold text-purple-700 hover:text-purple-800 underline"
                >
                  View all benefits &amp; promo codes
                </Link>
              </div>
              
              {/* VIP 등급 정보 표시 */}
              {vipMember && currentUser && currentUser.currentGrade !== undefined && (() => {
                const gradeCode = currentUser.currentGrade
                const gradeInfo = getGradeInfo(gradeCode)
                const gradeName = gradeInfo?.nameEn || ['Basic', 'Silver', 'Gold', 'Black', 'VVIP'][gradeCode] || `Grade ${gradeCode}`
                const subtotal = calculateSubtotal()
    const cartItemsForDiscount = buildCartItemsForDiscount()
                const vipBenefit = getVIPGradeBenefitForCheckout(gradeCode, subtotal, cartItemsForDiscount)
                const baseDiscountPct = vipBenefit?.benefit?.baseDiscountPercentage ?? 0
                const hotGoodsDiscountPct = vipBenefit?.benefit?.categoryDiscounts?.HotGoods
                // 최소 구매 금액 가져오기
                const storeState = useContentStore.getState() as any
                const foundBenefit = storeState.vipGradeBenefits?.find((b: any) => b.gradeCode === gradeCode && b.isActive)
                const minPurchaseAmount = foundBenefit?.minPurchaseAmount
                
                // 등급 색상 설정
                const gradeColors: Record<number, { bg: string; text: string; border: string }> = {
                  0: { bg: 'bg-gray-50', text: 'text-gray-700', border: 'border-gray-200' },
                  1: { bg: 'bg-slate-50', text: 'text-slate-700', border: 'border-slate-300' },
                  2: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-300' },
                  3: { bg: 'bg-gray-900', text: 'text-white', border: 'border-gray-700' },
                  4: { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-300' }
                }
                const colors = gradeColors[gradeCode] || gradeColors[0]
                
                return (
                  <div className={`mb-4 p-4 rounded-lg border ${colors.bg} ${colors.border} ${colors.text}`}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="font-semibold text-sm">Your VIP Grade:</span>
                        <span className="font-bold text-base">{gradeName}</span>
                      </div>
                    </div>
                    <div className="mt-2 text-xs font-medium space-y-1">
                      <div className="flex flex-wrap gap-2 items-center">
                        <span className="px-2 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-100">
                          Stickers: {baseDiscountPct}% off
                          {minPurchaseAmount && minPurchaseAmount > 0 && (
                            <span className="ml-1 text-purple-600">min ${minPurchaseAmount.toFixed(0)}</span>
                          )}
                        </span>
                        {hotGoodsDiscountPct !== undefined && (
                          <span className="px-2 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                            Market S: {hotGoodsDiscountPct}% off
                          </span>
                        )}
                      </div>
                      {vipBenefit?.freeShipping && (
                        <div className="flex items-center gap-1 text-green-700">
                          <span className="text-xs">✓ Free Regular Tracked Shipping Included</span>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })()}
              
              <div className="space-y-3">
                <div className="flex justify-between">
                                          <span className="text-gray-600">{t('checkout.subtotal')}</span>
                  <span className="font-medium">${calculateSubtotal().toFixed(2)}</span>
                </div>
                
                <div className="flex justify-between">
                  <span className="text-gray-600">{t('checkout.tax')} <span className="text-xs text-gray-500">({t('checkout.included')})</span></span>
                  <span className="font-medium">{gstIncludedLabel}</span>
                </div>
                
                 <div className="flex justify-between">
                   <span className="text-gray-600">{t('checkout.shipping')}</span>
                   <span className="font-medium">
                     {getShippingPrice(selectedShipping) === 0 ? t('checkout.freeShipping') : `$${getShippingPrice(selectedShipping).toFixed(2)}`}
                   </span>
                 </div>
                
                 {selectedShipping && (
                   <div className="text-sm text-gray-500 pl-4">
                     {selectedShipping.name} - {selectedShipping.deliveryTime}
                   </div>
                 )}

                 {/* VIP 등급 할인 표시 */}
                 {(() => {
                   if (!vipMember || !currentUser || currentUser.currentGrade === undefined) return null
                   const gradeCode = currentUser.currentGrade
                   const subtotal = calculateSubtotal()
                   const cartItemsForDiscount = buildCartItemsForDiscount()
                   const vipBenefit = getVIPGradeBenefitForCheckout(gradeCode, subtotal, cartItemsForDiscount)
                   
                   // 디버깅: 모든 VIP 등급 할인 확인
                   const gradeNames = ['Basic', 'Silver', 'Gold', 'Black', 'VVIP']
                   const gradeName = gradeNames[gradeCode] || `Grade ${gradeCode}`
                   
                   // 혜택 정보 가져오기 (minPurchaseAmount 확인용)
                   const storeState = useContentStore.getState() as any
                   const foundBenefit = storeState.vipGradeBenefits?.find((b: any) => b.gradeCode === gradeCode && b.isActive)
                   
                   console.log(`🎯 VIP ${gradeName} (등급 코드: ${gradeCode}) 할인 확인:`, {
                     gradeCode,
                     gradeName,
                     subtotal: `$${subtotal.toFixed(2)}`,
                     minPurchaseAmount: foundBenefit?.minPurchaseAmount ? `$${foundBenefit.minPurchaseAmount.toFixed(2)}` : '없음',
                     minPurchaseAmountCheck: foundBenefit?.minPurchaseAmount ? (subtotal >= foundBenefit.minPurchaseAmount ? '✅ 통과' : `❌ 실패 ($${(foundBenefit.minPurchaseAmount - subtotal).toFixed(2)} 부족)`) : '조건 없음',
                     vipBenefit: vipBenefit ? {
                       discount: `$${vipBenefit.discount.toFixed(2)}`,
                       freeShipping: vipBenefit.freeShipping,
                       baseDiscountPercentage: vipBenefit.benefit?.baseDiscountPercentage || 0,
                       maxDiscountAmount: vipBenefit.benefit?.maxDiscountAmount || '없음'
                     } : '혜택 없음',
                     benefitFound: !!vipBenefit,
                     discountApplied: (vipBenefit?.discount || 0) > 0
                   })
                   
                   if (!vipBenefit || vipBenefit.discount === 0) {
                     if (gradeCode >= 0 && gradeCode <= 4) {
                       // 혜택을 찾았지만 null이 반환된 경우, minPurchaseAmount 체크 실패 가능성 확인
                       const storeState = useContentStore.getState() as any
                       const foundBenefit = storeState.vipGradeBenefits?.find((b: any) => b.gradeCode === gradeCode && b.isActive)
                       console.warn(`⚠️ ${gradeName} 등급 할인이 적용되지 않았습니다.`, {
                         reason: !vipBenefit ? '혜택을 찾을 수 없음' : '할인 금액이 0',
                         gradeCode,
                         subtotal: `$${subtotal.toFixed(2)}`,
                         foundBenefit: foundBenefit ? {
                           minPurchaseAmount: foundBenefit.minPurchaseAmount ? `$${foundBenefit.minPurchaseAmount.toFixed(2)}` : '없음',
                           minPurchaseAmountCheck: foundBenefit.minPurchaseAmount ? (subtotal >= foundBenefit.minPurchaseAmount ? '통과' : `실패 ($${(foundBenefit.minPurchaseAmount - subtotal).toFixed(2)} 부족)`) : '조건 없음'
                         } : '혜택 없음'
                       })
                     }
                     return null
                   }
                   
                   // 등급명 가져오기
                   const gradeInfo = getGradeInfo(gradeCode)
                   const displayGradeName = gradeInfo?.nameEn || gradeName
                   
                   return (
                     <div className="flex justify-between text-purple-600 border-t pt-3">
                       <span className="font-medium">
                         VIP {displayGradeName} Discount
                       </span>
                       <span className="font-medium">-${vipBenefit.discount.toFixed(2)}</span>
                     </div>
                   )
                 })()}

                 {/* Discount Display - Promo Code 할인 */}
                 {appliedPromoCode && (
                   <div className="border-t pt-3 space-y-1">
                     <div className="flex justify-between text-green-600">
                       <span className="font-medium">
                         {formatPromoDiscountCaption(
                           appliedPromoCode.code,
                           formatPromoCustomerOffer(
                             resolveAppliedPromoDetails(appliedPromoCode.code),
                             promoProductNames
                           )
                         )}
                       </span>
                       <span className="font-medium">-${appliedPromoCode.discount.toFixed(2)}</span>
                     </div>
                   </div>
                 )}

                 {/* Promo Code Section */}
                 <div className="border-t pt-3">
                   {!appliedPromoCode ? (
                     <div className="space-y-2">
                       <label className="text-sm font-medium text-gray-700">Promo Code</label>
                       <div className="flex gap-2">
                         <input
                           type="text"
                           value={promoCodeInput}
                           onChange={(e) => {
                             setPromoCodeInput(e.target.value.toUpperCase())
                             setPromoCodeError(null)
                           }}
                           onKeyPress={(e) => {
                             if (e.key === 'Enter') {
                               e.preventDefault()
                               handleApplyPromoCode()
                             }
                           }}
                           placeholder="Enter promo code"
                           className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 uppercase"
                         />
                         <button
                           type="button"
                           onClick={handleApplyPromoCode}
                           className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
                         >
                           Apply
                         </button>
                       </div>
                       {promoCodeError && (
                         <p className="text-sm text-red-600">{promoCodeError}</p>
                       )}
                       <p className="text-xs text-gray-500">
                         Entering a school or daycare fundraising code? Type it above to receive 5% OFF and support your school!
                       </p>
                     </div>
                   ) : (
                     <div className="space-y-2">
                       <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-lg p-3">
                         <div className="flex flex-col gap-1">
                           <div className="flex items-center gap-2 flex-wrap">
                             <span className="text-sm font-medium text-green-800">Promo Code Applied:</span>
                             <span className="font-mono font-bold text-green-900">{appliedPromoCode.code}</span>
                             <span className="text-sm font-bold text-green-700">-${appliedPromoCode.discount.toFixed(2)}</span>
                           </div>
                           {(() => {
                             const promo = resolveAppliedPromoDetails(appliedPromoCode.code)
                             const offer = formatPromoCustomerOffer(promo, promoProductNames)
                             if (!offer) return null
                             return (
                               <p className="text-xs text-green-800">
                                 {promo && (promo.applicableCategories?.length || promo.applicableProducts?.length)
                                   ? `${offer} on eligible items only.`
                                   : `${offer}.`}
                               </p>
                             )
                           })()}
                         </div>
                         <button
                           type="button"
                           onClick={handleRemovePromoCode}
                           className="text-red-600 hover:text-red-700 text-sm font-medium"
                         >
                           Remove
                         </button>
                       </div>
                     </div>
                   )}
                 </div>

                 {/* Payment Fee Display */}
                 {(() => {
                   const selectedPaymentOption = paymentOptions.find(opt => opt.type === paymentMethod)
                   const paymentFee = selectedPaymentOption ? getPaymentFee(selectedPaymentOption, calculateSubtotal()) : 0
                   return paymentFee > 0 ? (
                     <div className="flex justify-between text-gray-600">
                       <span className="font-medium">Payment Fee</span>
                       <span className="font-medium">+${paymentFee.toFixed(2)}</span>
                     </div>
                   ) : null
                 })()}
                 
                <div className="border-t-2 border-gray-300 pt-3 mt-3">
                  {(() => {
                    const subtotal = calculateSubtotal()
                    const shipping = getShippingPrice(selectedShipping)
                    const selectedPaymentOption = paymentOptions.find(opt => opt.type === paymentMethod)
                    const paymentFee = selectedPaymentOption ? getPaymentFee(selectedPaymentOption, subtotal) : 0

                   const cartItemsForDiscount = buildCartItemsForDiscount()

                    // VIP 등급 할인 계산
                    let vipDiscount = 0
                    let vipGradeName = ''
                    if (vipMember && currentUser && currentUser.currentGrade !== undefined) {
                      const gradeCode = currentUser.currentGrade
                      const vipBenefit = getVIPGradeBenefitForCheckout(gradeCode, subtotal, cartItemsForDiscount)
                      
                      // 디버깅: 총액 계산 시 VIP 할인 확인
                      const gradeNames = ['Basic', 'Silver', 'Gold', 'Black', 'VVIP']
                      const gradeName = gradeNames[gradeCode] || `Grade ${gradeCode}`
                      
                      if (vipBenefit && vipBenefit.discount > 0) {
                        vipDiscount = vipBenefit.discount
                        const gradeInfo = getGradeInfo(gradeCode)
                        vipGradeName = gradeInfo?.nameEn || gradeName
                        
                        console.log(`✅ ${gradeName} 등급 할인 적용됨 (총액 계산):`, {
                          gradeCode,
                          gradeName: vipGradeName,
                          subtotal: `$${subtotal.toFixed(2)}`,
                          discount: `$${vipDiscount.toFixed(2)}`,
                          freeShipping: vipBenefit.freeShipping
                        })
                      } else {
                        console.log(`ℹ️ ${gradeName} 등급 할인 없음 (총액 계산):`, {
                          gradeCode,
                          gradeName,
                          subtotal: `$${subtotal.toFixed(2)}`,
                          reason: !vipBenefit ? '혜택을 찾을 수 없음' : '할인 금액이 0'
                        })
                      }
                    }
                    
                    const promoDiscount = appliedPromoCode ? appliedPromoCode.discount : 0
                    
                    // 중복 할인 허용 여부에 따라 총 할인 계산 (calculateTotal과 동일 로직)
                    let totalDiscount = 0
                    if (vipDiscount > 0 && promoDiscount > 0) {
                      const vipBenefit = vipMember && currentUser && currentUser.currentGrade !== undefined
                        ? getVIPGradeBenefitForCheckout(currentUser.currentGrade, subtotal, cartItemsForDiscount)
                        : null
                      const promoCodeInfo = appliedPromoCode 
                        ? resolveAppliedPromoDetails(appliedPromoCode.code)
                        : null
                      const vipAllowsStacking = vipBenefit?.benefit?.allowPromoCodeStacking !== false
                      const promoAllowsStacking = promoCodeInfo?.allowVIPStacking !== false
                      if (vipAllowsStacking && promoAllowsStacking) {
                        totalDiscount = Math.min(vipDiscount + promoDiscount, subtotal)
                      } else {
                        totalDiscount = Math.max(vipDiscount, promoDiscount)
                      }
                    } else {
                      totalDiscount = Math.min(vipDiscount + promoDiscount, subtotal)
                    }

                    const totalBeforeDiscount = subtotal + shipping + paymentFee
                    const finalTotal = Math.max(0, totalBeforeDiscount - totalDiscount)

                    if (totalDiscount <= 0) return null
                    
                    return (
                      <div className="mb-2">
                        <div className="flex justify-between text-sm text-gray-500">
                          <span>Subtotal + Shipping + Payment Fee</span>
                          <span>${totalBeforeDiscount.toFixed(2)}</span>
                        </div>
                        {vipDiscount > 0 && (
                          <div className="flex justify-between text-sm text-purple-600 font-medium">
                            <span>VIP {vipGradeName} Discount</span>
                            <span>-${vipDiscount.toFixed(2)}</span>
                          </div>
                        )}
                        {promoDiscount > 0 && (
                          <div className="flex justify-between text-sm text-green-600 font-medium">
                            <span>
                              {formatPromoCodeDiscountCaption(
                                appliedPromoCode?.code || '',
                                formatPromoCustomerOffer(
                                  appliedPromoCode ? resolveAppliedPromoDetails(appliedPromoCode.code) : undefined,
                                  promoProductNames
                                )
                              )}
                            </span>
                            <span>-${promoDiscount.toFixed(2)}</span>
                          </div>
                        )}
                      </div>
                    )
                  })()}
                  <div className="flex justify-between">
                    <span className="text-lg font-semibold text-gray-900">{t('checkout.total')}</span>
                    {(() => {
                      const subtotal = calculateSubtotal()
                      const shipping = getShippingPrice(selectedShipping)
                      const selectedPaymentOption = paymentOptions.find(opt => opt.type === paymentMethod)
                      const paymentFee = selectedPaymentOption ? getPaymentFee(selectedPaymentOption, subtotal) : 0
                      const cartItemsForDiscount = buildCartItemsForDiscount()
                      let vipDiscount = 0
                      if (vipMember && currentUser && currentUser.currentGrade !== undefined) {
                      const vipBenefit = getVIPGradeBenefitForCheckout(currentUser.currentGrade, subtotal, cartItemsForDiscount)
                        vipDiscount = vipBenefit?.discount || 0
                      }
                      const promoDiscount = appliedPromoCode ? appliedPromoCode.discount : 0

                      let totalDiscount = 0
                      if (vipDiscount > 0 && promoDiscount > 0) {
                        const vipBenefit = vipMember && currentUser && currentUser.currentGrade !== undefined
                          ? getVIPGradeBenefitForCheckout(currentUser.currentGrade, subtotal, cartItemsForDiscount)
                          : null
                        const promoCodeInfo = appliedPromoCode 
                          ? resolveAppliedPromoDetails(appliedPromoCode.code)
                          : null
                        const vipAllowsStacking = vipBenefit?.benefit?.allowPromoCodeStacking !== false
                        const promoAllowsStacking = promoCodeInfo?.allowVIPStacking !== false
                        totalDiscount = (vipAllowsStacking && promoAllowsStacking)
                          ? Math.min(vipDiscount + promoDiscount, subtotal)
                          : Math.max(vipDiscount, promoDiscount)
                      } else {
                        totalDiscount = Math.min(vipDiscount + promoDiscount, subtotal)
                      }

                      const finalTotal = Math.max(0, subtotal + shipping + paymentFee - totalDiscount)
                      return (
                        <span className="text-lg font-semibold text-gray-900">${finalTotal.toFixed(2)}</span>
                      )
                    })()}
                  </div>
                </div>
              </div>
              
              {cartHasMarketS && (
                <label className="mt-6 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-950">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                    checked={marketSHygieneAck}
                    onChange={(e) => setMarketSHygieneAck(e.target.checked)}
                  />
                  <span>{MARKET_S_HYGIENE_CHECKOUT}</span>
                </label>
              )}

              {cartHasPreorder && (
                <label className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-950">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                    checked={preorderAck}
                    onChange={(e) => setPreorderAck(e.target.checked)}
                  />
                  <span>{MARKET_S_PREORDER_CHECKOUT_ACK}</span>
                </label>
              )}
              
              <button
                type="submit"
                disabled={
                  isProcessing ||
                  closedPreorderItems.length > 0 ||
                  insufficientItems.length > 0 ||
                  (cartHasMarketS && !marketSHygieneAck) ||
                  (cartHasPreorder && !preorderAck)
                }
                className="w-full bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 disabled:from-slate-400 disabled:to-slate-500 text-white font-medium py-5 px-8 rounded-2xl transition-all duration-300 shadow-lg hover:shadow-xl disabled:cursor-not-allowed disabled:shadow-none mt-8 flex items-center justify-center space-x-3 text-lg"
              >
                {isProcessing ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                              <span>{t('checkout.processing')}</span>
                  </>
                ) : (
                  <>
                                              <span>{paymentMethod === 'stripe' ? 'Pay Now' : t('checkout.placeOrder')}</span>
                    <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform duration-300" />
                  </>
                )}
              </button>

              {paymentMethod === 'stripe' && (
                <div className="mt-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 shadow-sm">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="text-xs font-medium text-slate-700">Secure payment</span>
                      </span>
                      <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 shadow-sm">
                        <span className="text-xs text-slate-500">Powered by</span>
                        <span className="text-xs font-semibold tracking-wide text-slate-800">Stripe</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-2 py-1 shadow-sm" aria-label="Visa">
                        <svg width="34" height="14" viewBox="0 0 34 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                          <rect x="0.5" y="0.5" width="33" height="13" rx="3" stroke="#E2E8F0" />
                          <path d="M12.2 4.1 10.6 9.9H9.2L8.2 6.1c-.06-.23-.11-.32-.29-.42-.3-.16-.8-.31-1.23-.4l.03-.12h2.25c.29 0 .55.2.62.52l.52 2.8 1.3-3.32h1.1ZM18.2 9.9h-1.05l-.82-5.8h1.01l.86 5.8ZM22.1 4.24c.62 0 1.08.13 1.43.29l-.18.86c-.25-.1-.63-.21-1.1-.21-.47 0-.78.19-.78.45 0 .24.3.38.79.61.7.33 1.01.67 1.01 1.2 0 .9-.78 1.5-2.06 1.5-.68 0-1.3-.14-1.7-.32l.19-.88c.42.18 1.02.33 1.55.33.45 0 .86-.16.86-.5 0-.23-.2-.4-.73-.65-.62-.3-1.07-.66-1.07-1.17 0-.83.78-1.38 1.79-1.38ZM27.4 9.9h-1.04l-.41-1.12h-1.45l-.23 1.12h-1.02l1.47-5.8h1.1l1.58 5.8Zm-2.7-1.95h1l-.41-1.14c-.09-.26-.18-.62-.25-.9-.06.28-.13.64-.22.9l-.12.33Z" fill="#0F172A" opacity="0.8"/>
                        </svg>
                      </span>

                      <span className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-2 py-1 shadow-sm" aria-label="Mastercard">
                        <svg width="34" height="14" viewBox="0 0 34 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                          <rect x="0.5" y="0.5" width="33" height="13" rx="3" stroke="#E2E8F0" />
                          <circle cx="14" cy="7" r="3.8" fill="#EF4444" opacity="0.9"/>
                          <circle cx="20" cy="7" r="3.8" fill="#F59E0B" opacity="0.9"/>
                          <path d="M17 3.6c1 0 1.9.4 2.5 1.1-.6.7-1.5 1.1-2.5 1.1s-1.9-.4-2.5-1.1c.6-.7 1.5-1.1 2.5-1.1Zm0 4.8c1 0 1.9.4 2.5 1.1-.6.7-1.5 1.1-2.5 1.1s-1.9-.4-2.5-1.1c.6-.7 1.5-1.1 2.5-1.1Z" fill="#0F172A" opacity="0.12"/>
                        </svg>
                      </span>

                      <span className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-2 py-1 shadow-sm" aria-label="Apple Pay">
                        <svg width="44" height="14" viewBox="0 0 44 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                          <rect x="0.5" y="0.5" width="43" height="13" rx="3" stroke="#E2E8F0" />
                          <path d="M12.2 4.2c.5-.6.9-1.4.8-2.2-.7 0-1.6.5-2.1 1.1-.5.6-.9 1.4-.8 2.1.8.1 1.6-.4 2.1-1Z" fill="#0F172A" opacity="0.85"/>
                          <path d="M13 6.1c-.9-.1-1.6.5-2 .5-.4 0-1-.5-1.7-.5-.9 0-1.7.5-2.1 1.3-.9 1.6-.2 4 0 4.5.2.5.7 1.3 1.3 1.3.6 0 .8-.4 1.5-.4.7 0 .9.4 1.6.4.7 0 1.1-.7 1.3-1.2.2-.4.3-.7.3-.7s-1.2-.5-1.2-1.9c0-1.2 1-1.8 1-1.8-.5-.7-1.3-.8-1.6-.8Z" fill="#0F172A" opacity="0.85"/>
                          <path d="M18.7 10.9V6.1h1.4c1.2 0 2 .7 2 1.8 0 1.1-.8 1.8-2 1.8h-.6v1.2h-.8Zm.8-1.9h.6c.7 0 1.2-.4 1.2-1.1 0-.7-.4-1.1-1.2-1.1h-.6v2.2ZM23.2 10.9h-.8l1.7-4.8h.9l1.7 4.8h-.8l-.4-1.2h-1.8l-.4 1.2Zm1-3.1-.5 1.5h1.4l-.5-1.5c-.1-.3-.2-.6-.2-.8 0 .2-.1.5-.2.8ZM28.6 12.6h-.8l.7-1.8-1.7-4.7h.9l1 3.1c.1.3.2.7.2.9 0-.2.1-.6.2-.9l1-3.1h.9l-2.4 6.5ZM31.1 10.9V6.1h.8v4.8h-.8Z" fill="#0F172A" opacity="0.8"/>
                        </svg>
                      </span>

                      <span className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-2 py-1 shadow-sm" aria-label="Google Pay">
                        <svg width="52" height="14" viewBox="0 0 52 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                          <rect x="0.5" y="0.5" width="51" height="13" rx="3" stroke="#E2E8F0" />
                          <path d="M17.8 7.2c0 2-1.4 3.4-3.4 3.4s-3.4-1.4-3.4-3.4 1.4-3.4 3.4-3.4c1 0 1.8.4 2.4 1l-.7.7c-.4-.4-1-.7-1.7-.7-1.4 0-2.5 1.2-2.5 2.6s1.1 2.6 2.5 2.6c1.6 0 2.2-1.1 2.3-1.7h-2.3v-1h3.3c.1.2.1.5.1.9Z" fill="#0F172A" opacity="0.8"/>
                          <path d="M22 10.6c-1.2 0-2.2-.9-2.2-2.2S20.8 6.2 22 6.2s2.2.9 2.2 2.2-.9 2.2-2.2 2.2Zm0-3.5c-.7 0-1.3.6-1.3 1.3s.6 1.3 1.3 1.3 1.3-.6 1.3-1.3-.6-1.3-1.3-1.3Z" fill="#0F172A" opacity="0.8"/>
                          <path d="M26.7 10.6c-1.2 0-2.2-.9-2.2-2.2s.9-2.2 2.2-2.2 2.2.9 2.2 2.2-.9 2.2-2.2 2.2Zm0-3.5c-.7 0-1.3.6-1.3 1.3s.6 1.3 1.3 1.3 1.3-.6 1.3-1.3-.6-1.3-1.3-1.3Z" fill="#0F172A" opacity="0.8"/>
                          <path d="M31.9 6.3h.8v4c0 1.7-1 2.4-2.3 2.4-.8 0-1.5-.3-1.9-.9l.7-.5c.3.4.6.6 1.2.6.8 0 1.3-.5 1.3-1.4v-.4h0c-.2.3-.7.5-1.2.5-1.2 0-2.2-1-2.2-2.2s1-2.2 2.2-2.2c.5 0 1 .2 1.2.5h0v-.4Zm-1.1 3.5c.7 0 1.3-.6 1.3-1.3s-.6-1.3-1.3-1.3-1.3.6-1.3 1.3.6 1.3 1.3 1.3Z" fill="#0F172A" opacity="0.8"/>
                          <path d="M34.4 10.4V4.1h.9v6.3h-.9Z" fill="#0F172A" opacity="0.8"/>
                          <path d="M38.2 10.6c-1.2 0-2.1-.9-2.1-2.2 0-1.4.9-2.2 2-2.2 1.2 0 1.8.9 1.8 2.2v.1h-3c.1.8.6 1.2 1.3 1.2.6 0 .9-.3 1.2-.6l.7.5c-.4.6-1 1-1.9 1Zm-1.2-2.8h2c-.1-.5-.4-.8-1-.8-.5 0-.9.3-1 .8Z" fill="#0F172A" opacity="0.8"/>
                          <path d="M43.2 10.9V6.1h1.7c1.1 0 1.8.7 1.8 1.8 0 1.1-.7 1.8-1.8 1.8h-.8v1.2h-.9Zm.9-1.9h.7c.6 0 1-.4 1-1.1 0-.7-.4-1.1-1-1.1h-.7v2.2Z" fill="#0F172A" opacity="0.8"/>
                        </svg>
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}