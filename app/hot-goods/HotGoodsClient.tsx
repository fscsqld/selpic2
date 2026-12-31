'use client'

import React, { useMemo, useState, useEffect } from 'react'
import { useStore } from '@/lib/store'
import { useUserAuth } from '@/lib/userAuth'
import { useContentStore } from '@/lib/contentStore'
import { Filter, Search, Star, Sparkles } from 'lucide-react'
import Link from 'next/link'
import Header from '@/components/Header'
import MarketSLandingHero from '@/components/MarketSLandingHero'
import SeoProductJsonLd from '@/components/SeoProductJsonLd'
import ProductLikeButton from '@/components/ProductLikeButton'
import { resolveMarketSHeroCopy } from '@/lib/marketSHeroCopy'
import { isMarketSCatalogProduct, marketSSubcategoryIcon } from '@/lib/marketSSubcategory'
import { useStorefrontProducts } from '@/lib/useStorefrontProducts'
import type { Product } from '@/lib/store'
import type { CategoryHeroSlide } from '@/lib/contentStore'
import { formatReviewCountLabel } from '@/lib/reviewCountLabel'
import { productCardHasCatalogRating } from '@/lib/productCardImageLayout'
import { isProductOutOfStock } from '@/lib/likedProductStock'
import {
  MARKET_S_HUB_FILTER_ALL,
  MARKET_S_HUB_FILTER_PREORDER,
  marketSHubFilterOptions,
  productMatchesMarketSHubFilter,
} from '@/lib/marketSHubFilter'
import {
  formatPreorderShipsFromLabel,
  getMarketSPreorderUnavailableLabel,
  isMarketSComingSoonProduct,
  isMarketSPreorderClosed,
  isMarketSPreorderOpen,
  MARKET_S_COMING_SOON_CTA,
  MARKET_S_PREORDER_BADGE,
  MARKET_S_PREORDER_CLOSED_BADGE,
  MARKET_S_PREORDER_CTA,
  shouldShowMarketSPreorderCountdown,
  type MarketSSalesMode,
} from '@/lib/marketSPreorder'
import MarketSPreorderCountdown from '@/components/market-s/MarketSPreorderCountdown'
import MarketSAuthorisedBrandsTrust from '@/components/market-s/MarketSAuthorisedBrandsTrust'
import { resolveStorefrontImageSrc } from '@/lib/optimizeStorefrontImageUrl'
import {
  isAuthorisedMarketSBrand,
  MARKET_S_AUTHORISED_BADGE_LABEL,
  type MarketSAuthorisedBrand,
} from '@/lib/marketSAuthorisedBrands'
import { isStorefrontCmsLive } from '@/lib/storefrontSectionContent'
import type { MerchantShippingOptionLike } from '@/lib/seo/merchantListingJsonLd'

// Market S 상품 타입 정의
interface MarketSProduct {
  id: string
  name: string
  description: string
  price: number
  originalPrice?: number
  image: string
  category: string
  subcategory?: string
  size?: string
  brand?: string
  spfLevel?: string // SPF 30, 50, 50+ 등
  type?: string // 타입/용도
  color?: string
  scent?: string // 향 (선스틱용)
  rating: number
  reviews: number
  inStock: boolean
  isNew?: boolean
  isBestSeller?: boolean
  isPopular?: boolean
  isLimitedEdition?: boolean
  hasDetailPage?: boolean
  isHotGoods: boolean
  features: string[]
  trending?: boolean // 트렌딩 아이템
  stockQuantity?: number
  safetyStock?: number
  incomingStock?: number
  salesMode?: MarketSSalesMode
  preorderSupplierConfirmed?: boolean
  preorderShipsFrom?: string
  preorderClosesAt?: string
  preorderCountdownEnabled?: boolean
  preorderMaxQty?: number
  preorderSoldCount?: number
  preorderNote?: string
}

function mapMarketSProducts(products: Product[]): MarketSProduct[] {
  const baseProducts = products.filter((product) => isMarketSCatalogProduct(product))
  return baseProducts.map((product) => {
    const stockQty = typeof (product as any).stockQuantity === 'number'
      ? Math.max(0, (product as any).stockQuantity)
      : undefined
    const calculatedInStock = stockQty !== undefined
      ? stockQty > 0
      : product.inStock
    const ratingRaw = (product as any).rating
    const reviewsRaw = (product as any).reviews
    return {
      id: product.id,
      name: product.name,
      description: product.description,
      price: product.price,
      originalPrice: product.originalPrice,
      image: product.image,
      category: String(product.category || 'HotGoods'),
      subcategory: product.subcategory,
      size: (product as any).size,
      brand: (product as any).brand,
      rating: typeof ratingRaw === 'number' && Number.isFinite(ratingRaw) ? ratingRaw : 0,
      reviews: typeof reviewsRaw === 'number' && Number.isFinite(reviewsRaw) ? Math.max(0, reviewsRaw) : 0,
      inStock: calculatedInStock,
      isNew: (product as any).isNew || false,
      isBestSeller: (product as any).isBestSeller || false,
      isPopular: (product as any).isPopular || false,
      isLimitedEdition: !!product.isLimitedEdition,
      hasDetailPage: product.hasDetailPage !== false,
      isHotGoods: product.isHotGoods || true,
      features: (product as any).features || ['Hot Item'],
      trending: (product as any).trending || false,
      type: (product as any).type,
      color: (product as any).color,
      scent: (product as any).scent,
      spfLevel: (product as any).spfLevel,
      stockQuantity: stockQty,
      safetyStock: (product as any).safetyStock,
      incomingStock: (product as any).incomingStock,
      salesMode: (product as any).salesMode,
      preorderSupplierConfirmed: !!(product as any).preorderSupplierConfirmed,
      preorderShipsFrom: (product as any).preorderShipsFrom || '',
      preorderClosesAt: (product as any).preorderClosesAt || '',
      preorderCountdownEnabled: !!(product as any).preorderCountdownEnabled,
      preorderMaxQty: (product as any).preorderMaxQty,
      preorderSoldCount: (product as any).preorderSoldCount,
      preorderNote: (product as any).preorderNote || '',
    }
  })
}

export default function HotGoodsClient({
  initialProducts = [],
  initialShippingOptions,
  initialHeroSlides = [],
  initialCategoryTitle = 'Market S',
  initialCategoryDescription = '',
  initialAuthorisedBrands,
}: {
  initialProducts?: Product[]
  initialShippingOptions?: MerchantShippingOptionLike[]
  initialHeroSlides?: CategoryHeroSlide[]
  initialCategoryTitle?: string
  initialCategoryDescription?: string
  /** Present only when the server read live CMS. */
  initialAuthorisedBrands?: MarketSAuthorisedBrand[]
}) {
  const { products: storeProducts, addToCart } = useStore()
  const products = useStorefrontProducts(initialProducts)
  const { isLoggedIn } = useUserAuth()
  const [isMounted, setIsMounted] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>(MARKET_S_HUB_FILTER_ALL)
  const [sortBy, setSortBy] = useState<string>('price-low')
  const [showFilters, setShowFilters] = useState(false)
  
  // 클라이언트에서만 마운트 확인
  useEffect(() => {
    setIsMounted(true)
  }, [])

  useEffect(() => {
    if (!isMounted || typeof window === 'undefined') return
    try {
      const filter = new URLSearchParams(window.location.search).get('filter')?.trim().toLowerCase()
      if (filter === MARKET_S_HUB_FILTER_PREORDER) {
        setSelectedCategory(MARKET_S_HUB_FILTER_PREORDER)
        setShowFilters(true)
      }
    } catch {
      /* ignore */
    }
  }, [isMounted])
  
  const { 
    getActiveContentBySection, 
    getActiveCategoryHeroSlides, 
    categoryHeroSlides: allCategoryHeroSlides,
    _hasHydrated: storeHydrated,
    siteConfigRemoteSynced,
    categoryItems,
    getActiveCategoryItems,
    marketSAuthorisedBrands: storeAuthorisedBrands,
  } = useContentStore()
  const contentHydrated = isStorefrontCmsLive(
    storeHydrated,
    siteConfigRemoteSynced,
    Boolean(initialAuthorisedBrands) || initialHeroSlides.length > 0
  )
  const marketSAuthorisedBrands = contentHydrated
    ? storeAuthorisedBrands
    : initialAuthorisedBrands ?? storeAuthorisedBrands
  
  // 카테고리별 Hero Slide 가져오기
  const categoryHeroSlides = React.useMemo(() => {
    if (!contentHydrated) {
      return initialHeroSlides
    }
    return getActiveCategoryHeroSlides('hot-goods')
  }, [allCategoryHeroSlides, getActiveCategoryHeroSlides, contentHydrated, initialHeroSlides])
  
  // 카테고리 정보 가져오기
  const categoryInfo = React.useMemo(() => {
    if (!contentHydrated) {
      return {
        title: (initialCategoryTitle || '').trim() || 'Market S',
        description: (initialCategoryDescription || '').trim(),
      }
    }
    const activeCategories = getActiveCategoryItems()
    const marketSCategory = activeCategories.find(cat => cat.linkUrl === '/hot-goods' || cat.title === 'Market S')
    return {
      title: (marketSCategory?.title || '').trim() || 'Market S',
      description: (marketSCategory?.description || '').trim(),
    }
  }, [
    contentHydrated,
    categoryItems,
    getActiveCategoryItems,
    initialCategoryTitle,
    initialCategoryDescription,
  ])
  
  // 🆕 현재 슬라이드 인덱스 상태 관리
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0)

  const slideText = React.useMemo(() => {
    const currentSlide = categoryHeroSlides[currentSlideIndex] || categoryHeroSlides[0]
    return resolveMarketSHeroCopy({
      slideTitle: currentSlide?.title,
      slideSubtitle: currentSlide?.subtitle,
      categoryTitle: categoryInfo.title,
      categoryDescription: categoryInfo.description,
    })
  }, [categoryHeroSlides, categoryInfo, currentSlideIndex])

  // 🆕 슬라이드 변경 핸들러
  const handleSlideChange = React.useCallback((index: number) => {
    setCurrentSlideIndex(index)
  }, [])

  // Content Store에서 동적 콘텐츠 가져오기
  const hotGoodsContent = getActiveContentBySection('hot-goods')
  
  const searchPlaceholder = React.useMemo(() => {
    if (!isMounted || !contentHydrated) {
      return 'Search Market S...'
    }
    return hotGoodsContent.find(item => item.title === 'Search Placeholder')?.content || 'Search Market S...'
  }, [isMounted, contentHydrated, hotGoodsContent])
  
  const filterButton = React.useMemo(() => {
    if (!isMounted || !contentHydrated) {
      return 'Filter'
    }
    return hotGoodsContent.find(item => item.title === 'Filter Button')?.content || 'Filter'
  }, [isMounted, contentHydrated, hotGoodsContent])
  
  const noResultsMessage = React.useMemo(() => {
    if (!isMounted || !contentHydrated) {
      return 'No items found matching your search criteria.'
    }
    return hotGoodsContent.find(item => item.title === 'No Results Message')?.content || 'No items found matching your search criteria.'
  }, [isMounted, contentHydrated, hotGoodsContent])
  
  const noResultsSubmessage = React.useMemo(() => {
    if (!isMounted || !contentHydrated) {
      return 'Try different search terms or filters.'
    }
    return hotGoodsContent.find(item => item.title === 'No Results Submessage')?.content || 'Try different search terms or filters.'
  }, [isMounted, contentHydrated, hotGoodsContent])

  const marketSProducts = useMemo(() => mapMarketSProducts(products), [products])

  const hasMarketSProducts = marketSProducts.length > 0
  const openPreorderProducts = useMemo(
    () => marketSProducts.filter((p) => isMarketSPreorderOpen(p)),
    [marketSProducts]
  )
  const bannerCountdownProduct = useMemo(
    () => openPreorderProducts.find((p) => shouldShowMarketSPreorderCountdown(p)) || null,
    [openPreorderProducts]
  )

  const typingText = 'MARKET S: COMING SOON'
  const [typed, setTyped] = useState('')
  useEffect(() => {
    if (hasMarketSProducts) return
    let i = 0
    setTyped('')
    const t = window.setInterval(() => {
      i += 1
      setTyped(typingText.slice(0, i))
      if (i >= typingText.length) {
        window.clearInterval(t)
      }
    }, 55)
    return () => window.clearInterval(t)
  }, [hasMarketSProducts, typingText])

  const availableSubcategories = React.useMemo(() => {
    const subcategories = new Set<string>()
    marketSProducts.forEach((product) => {
      if (product.subcategory) subcategories.add(product.subcategory)
    })
    return Array.from(subcategories)
  }, [marketSProducts])

  const hubSubcategoryFilters = React.useMemo(
    () => marketSHubFilterOptions(availableSubcategories),
    [availableSubcategories]
  )

  // 필터링 및 검색 로직
  const filteredProducts = useMemo(() => {
    // 재고가 0인 상품도 표시 (Sold Out으로 표시됨)
    let filtered = [...marketSProducts]

    // 검색어 필터링
    if (searchTerm.trim()) {
      filtered = filtered.filter(product =>
        product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        product.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        String(product.subcategory || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        String(product.brand || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (product.features && product.features.some(feature => feature.toLowerCase().includes(searchTerm.toLowerCase())))
      )
    }

    // 카테고리 및 서브카테고리 필터링 (통합)
    if (selectedCategory !== MARKET_S_HUB_FILTER_ALL) {
      filtered = filtered.filter((product) =>
        productMatchesMarketSHubFilter(product, selectedCategory)
      )
    }

    // 정렬
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'price-low':
          return a.price - b.price
        case 'price-high':
          return b.price - a.price
        case 'rating':
          return b.rating - a.rating
        case 'newest': {
          const aPre = isMarketSPreorderOpen(a) ? 1 : 0
          const bPre = isMarketSPreorderOpen(b) ? 1 : 0
          if (aPre !== bPre) return bPre - aPre
          if (a.isNew && !b.isNew) return -1
          if (!a.isNew && b.isNew) return 1
          return 0
        }
        case 'trending':
        default:
          // 트렌딩 아이템 우선, 그 다음 평점
          if (a.trending && !b.trending) return -1
          if (!a.trending && b.trending) return 1
          return b.rating - a.rating
      }
    })

    return filtered
  }, [marketSProducts, searchTerm, selectedCategory, sortBy])

  const handleAddToCart = (product: MarketSProduct) => {
    if (isMarketSComingSoonProduct(product) || isProductOutOfStock(product)) {
      const closedLabel = getMarketSPreorderUnavailableLabel(product)
      alert(
        isMarketSComingSoonProduct(product)
          ? 'This item is coming soon and cannot be purchased yet.'
          : closedLabel
            ? `${closedLabel}. It will be available again when stock is listed for sale.`
            : 'This item is currently out of stock.'
      )
      return
    }
    const catalogProduct = products.find((item) => item.id === product.id) || storeProducts.find((item) => item.id === product.id)
    const cartItem = {
      product: catalogProduct || product,
      quantity: 1,
      customizations: {}
    }
    
    const success = addToCart(cartItem, isLoggedIn)
    
    if (success) {
      alert(isMarketSPreorderOpen(product) ? 'Pre-order added to cart!' : 'Item added to cart!')
    } else {
      alert('Failed to add item to cart')
    }
  }

  const getCategoryLabel = (category: string) => {
    const labels: Record<string, string> = {
      sunscreen: 'UV Protection',
      coolpatch: 'Cool Patch',
      beauty: 'Beauty',
      lifestyle: 'Lifestyle',
      other: 'Other',
      HotGoods: 'Market S',
      Stickers: 'Stickers',
      Stamps: 'Stamps',
      PhoneCases: 'Phone Cases'
    }
    // 카테고리 이름을 그대로 표시하거나, 매핑된 라벨 반환
    return labels[category] || category.charAt(0).toUpperCase() + category.slice(1)
  }

  if (!hasMarketSProducts) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-violet-50">
        <Header />

        {categoryHeroSlides.length > 0 ? (
          <MarketSLandingHero
            slides={categoryHeroSlides}
            title={slideText.title}
            subtitle={slideText.subtitle}
            onSlideChange={handleSlideChange}
          />
        ) : null}

        <section className="relative py-16 sm:py-20 overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,rgba(112,0,255,0.12),transparent_60%)]" />
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            {categoryHeroSlides.length > 0 ? (
              <h2 className="mt-2 text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                <span className="bg-clip-text text-transparent bg-gradient-to-r from-violet-700 to-fuchsia-600">
                  {typed}
                </span>
                <span className="inline-block w-[0.6ch] align-baseline animate-pulse text-slate-500" aria-hidden>
                  |
                </span>
              </h2>
            ) : (
              <h1 className="mt-6 text-3xl sm:text-5xl font-black text-slate-900 tracking-tight">
                <span className="bg-clip-text text-transparent bg-gradient-to-r from-violet-700 to-fuchsia-600">
                  {typed}
                </span>
                <span className="inline-block w-[0.6ch] align-baseline animate-pulse text-slate-500" aria-hidden>
                  |
                </span>
              </h1>
            )}
            <p className="mt-4 text-base sm:text-lg text-slate-600">
              We’re curating only the hottest items—coming soon.
            </p>
            <div className="mt-8 text-left max-w-2xl mx-auto">
              <MarketSAuthorisedBrandsTrust
                brands={contentHydrated ? marketSAuthorisedBrands : initialAuthorisedBrands ?? []}
              />
            </div>

            <div className="mt-10 flex justify-center">
              <div className="w-full max-w-xl rounded-2xl bg-white/80 backdrop-blur-sm shadow-lg ring-1 ring-slate-200/80 p-6 sm:p-7 text-left">
                <h2 className="text-lg font-extrabold text-slate-900">
                  Tell us what you want to see on MARKET S
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Share your idea and we’ll curate better picks based on your feedback.
                </p>
                <div className="mt-5 flex flex-col sm:flex-row gap-3">
                  <Link
                    href="/contact?from=hot-goods&type=market_s"
                    className="w-full sm:w-auto btn-ux btn-ux-solid-purple"
                  >
                    Submit an idea
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Skeleton Grid (6) */}
        <section className="pb-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80 overflow-hidden">
                  <div className="h-48 bg-slate-100 animate-pulse" />
                  <div className="p-4 space-y-3">
                    <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 w-5/6 bg-slate-100 rounded animate-pulse" />
                    <div className="flex items-center justify-between pt-2">
                      <div className="h-6 w-24 bg-slate-100 rounded animate-pulse" />
                      <div className="h-10 w-28 bg-slate-100 rounded-xl animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <SeoProductJsonLd
        pageName="Market S"
        pagePath="/hot-goods"
        initialShippingOptions={initialShippingOptions}
        products={filteredProducts.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          image: p.image,
          price: p.price,
          category: p.category,
          subcategory: p.subcategory,
          isHotGoods: p.isHotGoods,
          brand: p.brand,
          inStock: p.inStock,
          stockQuantity: p.stockQuantity,
          salesMode: p.salesMode,
          preorderSupplierConfirmed: p.preorderSupplierConfirmed,
          preorderShipsFrom: p.preorderShipsFrom,
          preorderClosesAt: p.preorderClosesAt,
          preorderMaxQty: p.preorderMaxQty,
          preorderSoldCount: p.preorderSoldCount,
          rating: p.rating,
          reviews: p.reviews
        }))}
      />

      {/* Hero — left wall / charcoal overlay (Market S only; not homepage or Stickers) */}
      <MarketSLandingHero
        slides={categoryHeroSlides}
        title={slideText.title}
        subtitle={slideText.subtitle}
        onSlideChange={handleSlideChange}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <MarketSAuthorisedBrandsTrust
          brands={contentHydrated ? marketSAuthorisedBrands : initialAuthorisedBrands ?? []}
          className="mb-8"
        />

        {openPreorderProducts.length > 0 && (
          <div
            id="preorder"
            className="mb-8 rounded-2xl overflow-hidden bg-stone-900 text-stone-50 flex flex-col sm:flex-row"
          >
            <div className="sm:w-2/5 min-h-[160px] relative bg-stone-800">
              {openPreorderProducts[0]?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={
                    resolveStorefrontImageSrc(openPreorderProducts[0].image) ||
                    openPreorderProducts[0].image
                  }
                  alt={openPreorderProducts[0].name}
                  className="absolute inset-0 w-full h-full object-cover opacity-90"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              ) : null}
            </div>
            <div className="flex-1 p-6 sm:p-8 flex flex-col justify-center gap-3">
              <p className="text-xs font-semibold tracking-[0.2em] text-stone-300">
                {MARKET_S_PREORDER_BADGE}
              </p>
              <h2 className="text-2xl font-semibold tracking-tight">Market S Pre-order</h2>
              <p className="text-sm text-stone-300 max-w-md">
                Limited drops with confirmed supply. Charged now, ships on the date shown.
              </p>
              {bannerCountdownProduct ? (
                <MarketSPreorderCountdown
                  product={bannerCountdownProduct}
                  className="mt-2 max-w-lg"
                />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory(MARKET_S_HUB_FILTER_PREORDER)
                  setShowFilters(true)
                  document.getElementById('market-s-product-grid')?.scrollIntoView({ behavior: 'smooth' })
                }}
                className="self-start mt-1 px-4 py-2 text-sm font-medium bg-stone-50 text-stone-900 rounded-md hover:bg-white transition-colors"
              >
                View drops
              </button>
            </div>
          </div>
        )}

        {/* 검색 및 필터 */}
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row gap-4 mb-6">
            {/* 검색바 */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder={searchPlaceholder}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500"
              />
            </div>
            
            {/* 필터 토글 버튼 */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center px-4 py-3 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              <Filter className="w-5 h-5 mr-2" />
              {filterButton}
            </button>
          </div>

          {/* 필터 옵션들 */}
          {showFilters && (
            <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 mb-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 카테고리 필터 - 서브카테고리 포함 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Pack type</label>
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-red-500 focus:border-red-500"
                  >
                    <option value={MARKET_S_HUB_FILTER_ALL}>All pack types</option>
                    {openPreorderProducts.length > 0 && (
                      <option value={MARKET_S_HUB_FILTER_PREORDER}>Pre-order</option>
                    )}
                    {hubSubcategoryFilters.map((row) => (
                      <option key={row.value} value={row.value}>
                        {row.icon} {row.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 정렬 - 간소화된 옵션 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Sort By</label>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-red-500 focus:border-red-500"
                  >
                    <option value="trending">🔥 Trending</option>
                    <option value="newest">✨ Newest</option>
                    <option value="rating">⭐ Highest Rating</option>
                    <option value="price-low">💰 Price: Low to High</option>
                    <option value="price-high">💰 Price: High to Low</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 상품 목록 */}
        <div
          id="market-s-product-grid"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6"
        >
          {filteredProducts.map((product) => {
            const stockQty =
              typeof product.stockQuantity === 'number' ? Math.max(0, product.stockQuantity) : undefined
            const safety = typeof product.safetyStock === 'number' ? Math.max(0, product.safetyStock) : undefined
            const lowStockThreshold = Math.max(safety ?? 0, 5)
            const preorderOpen = isMarketSPreorderOpen(product)
            const preorderClosed = isMarketSPreorderClosed(product)
            const preorderUnavailableLabel = getMarketSPreorderUnavailableLabel(product)
            const comingSoon = isMarketSComingSoonProduct(product)
            const isOutOfStock = isProductOutOfStock(product)
            const isLowStock =
              !preorderOpen &&
              !preorderClosed &&
              stockQty !== undefined &&
              stockQty > 0 &&
              stockQty <= lowStockThreshold &&
              !isOutOfStock
            const shipsLabel = formatPreorderShipsFromLabel(product.preorderShipsFrom)
            const cartLabel = comingSoon
              ? MARKET_S_COMING_SOON_CTA
              : preorderUnavailableLabel
                ? preorderUnavailableLabel
                : isOutOfStock
                  ? 'Out of Stock'
                  : preorderOpen
                    ? MARKET_S_PREORDER_CTA
                    : 'Cart'
            return (
            <div key={product.id} className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden hover:shadow-md transition-shadow">
              {/* 상품 이미지 */}
              <div className="relative">
                {(product as any).hasDetailPage !== false ? (
                  <Link href={`/products/${product.id}`}>
                    <img
                      src={resolveStorefrontImageSrc(product.image) || product.image}
                      alt={product.name}
                      className="w-full h-48 object-cover cursor-pointer hover:opacity-90 transition-opacity"
                      onError={(e) => {
                        e.currentTarget.src = '/apple-touch-icon.png'
                      }}
                    />
                  </Link>
                ) : (
                  <img
                    src={resolveStorefrontImageSrc(product.image) || product.image}
                    alt={product.name}
                    className="w-full h-48 object-cover"
                    onError={(e) => {
                      e.currentTarget.src = '/apple-touch-icon.png'
                    }}
                  />
                )}
                {isOutOfStock && !preorderOpen && (
                  <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center pointer-events-none z-[5]">
                    <span className="text-white font-medium">
                      {comingSoon
                        ? MARKET_S_COMING_SOON_CTA
                        : preorderUnavailableLabel || 'Out of Stock'}
                    </span>
                  </div>
                )}
                {/* 배지 */}
                <div className="absolute top-2 left-2 flex flex-col gap-1 z-10">
                  {preorderOpen && (
                    <span className="bg-stone-900 text-stone-50 text-[10px] px-2 py-1 rounded font-semibold tracking-wide">
                      {MARKET_S_PREORDER_BADGE}
                    </span>
                  )}
                  {preorderClosed && (
                    <span className="bg-stone-200 text-stone-700 text-[10px] px-2 py-1 rounded font-semibold tracking-wide">
                      {MARKET_S_PREORDER_CLOSED_BADGE}
                    </span>
                  )}
                  {comingSoon && !preorderOpen && (
                    <span className="bg-amber-100 text-amber-900 text-[10px] px-2 py-1 rounded font-semibold tracking-wide">
                      COMING SOON
                    </span>
                  )}
                  {product.trending && (
                    <span className="bg-gradient-to-r from-red-500 to-pink-500 text-white text-xs px-2 py-1 rounded-full font-bold flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      TRENDING
                    </span>
                  )}
                  {product.isNew && (
                    <span className="bg-green-500 text-white text-xs px-2 py-1 rounded-full">NEW ARRIVAL</span>
                  )}
                  {product.isBestSeller && (
                    <span className="bg-orange-500 text-white text-xs px-2 py-1 rounded-full">BEST SELLER</span>
                  )}
                  {product.isPopular && (
                    <span className="bg-blue-500 text-white text-xs px-2 py-1 rounded-full">POPULAR</span>
                  )}
                  {product.isLimitedEdition && (
                    <span className="bg-amber-500 text-white text-xs px-2 py-1 rounded-full">LIMITED EDITION</span>
                  )}
                  {isLowStock && typeof stockQty === 'number' && (
                    <span className="bg-white/90 text-red-600 text-xs px-2 py-1 rounded-full border border-red-100">
                      Only {stockQty} left
                    </span>
                  )}
                </div>
                <div className="absolute bottom-2 right-2 z-10">
                  <ProductLikeButton productId={product.id} variant="compact" />
                </div>
              </div>

              {/* 상품 정보 */}
              <div className="p-4">
                <h3 className="text-lg font-semibold text-gray-900 mb-2 line-clamp-2">{product.name}</h3>
                <p className="text-gray-600 text-sm mb-3 line-clamp-2">{product.description}</p>

                {/* 상품 특성 */}
                <div className="flex flex-wrap gap-1 mb-3">
                  {/* 서브카테고리가 있으면 서브카테고리 표시, 없으면 카테고리 표시 */}
                  {product.subcategory ? (
                    <span className="bg-red-100 text-red-800 text-xs px-2 py-1 rounded">
                      {marketSSubcategoryIcon(product.subcategory)} {product.subcategory}
                    </span>
                  ) : (
                    <span className="bg-red-100 text-red-800 text-xs px-2 py-1 rounded">
                      {getCategoryLabel(product.category)}
                    </span>
                  )}
                  {product.brand && (
                    <span className="bg-indigo-100 text-indigo-700 text-xs px-2 py-1 rounded">
                      {product.brand}
                    </span>
                  )}
                  {isAuthorisedMarketSBrand(marketSAuthorisedBrands, product.brand) && (
                    <span className="bg-emerald-100 text-emerald-800 text-xs px-2 py-1 rounded font-medium">
                      {MARKET_S_AUTHORISED_BADGE_LABEL}
                    </span>
                  )}
                  {product.size && (
                    <span className="bg-gray-100 text-gray-700 text-xs px-2 py-1 rounded">
                      📏 {product.size}
                    </span>
                  )}
                  {product.color && (
                    <span className="bg-pink-100 text-pink-700 text-xs px-2 py-1 rounded">
                      🎨 {product.color}
                    </span>
                  )}
                  {product.spfLevel && (
                    <span className="bg-yellow-100 text-yellow-800 text-xs px-2 py-1 rounded">
                      {product.spfLevel}
                    </span>
                  )}
                  {product.type && (
                    <span className="bg-blue-100 text-blue-800 text-xs px-2 py-1 rounded">
                      {product.type}
                    </span>
                  )}
                  {product.scent && (
                    <span className="bg-purple-100 text-purple-800 text-xs px-2 py-1 rounded">
                      {product.scent}
                    </span>
                  )}
                </div>

                {/* 평점 — hide until real review counts exist */}
                {productCardHasCatalogRating(product.rating) && product.reviews > 0 ? (
                <div className="flex items-center mb-3">
                  <div className="flex items-center">
                    {[...Array(5)].map((_, i) => (
                      <Star
                        key={i}
                        className={`w-4 h-4 ${
                          i < Math.floor(product.rating)
                            ? 'text-yellow-400 fill-current'
                            : 'text-gray-300'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-sm text-gray-600 ml-2">
                    {product.rating} ({formatReviewCountLabel(product.reviews)})
                  </span>
                </div>
                ) : null}

                {/* 가격 및 주문 버튼 */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xl font-bold text-gray-900">
                      ${product.price.toFixed(2)}
                      {product.originalPrice && product.originalPrice > product.price && (
                        <span className="text-sm text-gray-500 line-through ml-2">
                          ${product.originalPrice.toFixed(2)}
                        </span>
                      )}
                    </div>
                    {preorderOpen && shipsLabel ? (
                      <div className="text-xs text-stone-600 font-medium mt-0.5">{shipsLabel}</div>
                    ) : null}
                    {preorderOpen ? (
                      <MarketSPreorderCountdown product={product} compact />
                    ) : null}
                    {isLowStock && typeof stockQty === 'number' && (
                      <div className="text-xs text-red-600 font-medium">
                        Only {stockQty} left
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => handleAddToCart(product)}
                    disabled={isOutOfStock}
                    className={`shrink-0 px-3 py-2 text-sm ${
                      isOutOfStock
                        ? 'rounded-xl bg-gray-300 text-gray-500 cursor-not-allowed'
                        : preorderOpen
                          ? 'rounded-xl bg-stone-900 text-stone-50 hover:bg-stone-800'
                          : 'btn-ux btn-ux-cart'
                    }`}
                  >
                    {cartLabel}
                  </button>
                </div>
              </div>
            </div>
          )})}
        </div>

        {filteredProducts.length === 0 && (
          <div className="text-center py-12">
            <div className="text-gray-400 mb-4">
              <Search className="w-16 h-16 mx-auto" />
            </div>
            <p className="text-gray-500 text-lg">{noResultsMessage}</p>
            <p className="text-gray-400 text-sm mt-2">{noResultsSubmessage}</p>
          </div>
        )}
      </div>
    </div>
  )
}

