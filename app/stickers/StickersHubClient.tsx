'use client'

import React, { useState, useEffect } from 'react'
import { Search, Filter, ArrowRight } from 'lucide-react'
import { useStore, Product } from '@/lib/store'
import { useContentStore } from '@/lib/contentStore'
import ProductCard from '@/components/ProductCard'
import CustomizationModal from '@/components/CustomizationModal'
import Header from '@/components/Header'
import CategoryCharcoalHero from '@/components/CategoryCharcoalHero'
import SeoProductJsonLd from '@/components/SeoProductJsonLd'
import Link from 'next/link'
import {
  sortProductsByCatalogPrice,
  type StorefrontPriceSort,
} from '@/lib/storefrontProductSort'
import { getStickersSubcategoryHref } from '@/lib/stickersSubcategoryHref'
import { resolveCategoryHubHeroCopy } from '@/lib/marketSHeroCopy'
import { useStorefrontProducts } from '@/lib/useStorefrontProducts'
import type { MerchantShippingOptionLike } from '@/lib/seo/merchantListingJsonLd'
import { isStorefrontCmsLive } from '@/lib/storefrontSectionContent'
import type { StickersHubCmsSnapshot } from '@/lib/stickersHubCms'

const SubcategoryImageDisplay = ({ src, emoji, alt }: { src: string, emoji?: string, alt: string }) => {
  const initialSrc = (src || '').trim()
  const usableSrc = initialSrc.startsWith('indexeddb://') ? '' : initialSrc
  const [actualSrc, setActualSrc] = useState<string>(usableSrc)
  const [imageError, setImageError] = useState(!usableSrc)

  useEffect(() => {
    const s = (src || '').trim()
    if (!s || s.startsWith('indexeddb://')) {
      setActualSrc('')
      setImageError(true)
      return
    }
    setActualSrc(s)
    setImageError(false)
  }, [src])

  if (imageError || !actualSrc) {
    return <div className="text-4xl">{emoji || '📝'}</div>
  }
  
  return (
    <div className="w-16 h-16 mx-auto rounded-lg overflow-hidden bg-gray-100 flex items-center justify-center">
      <img 
        src={actualSrc} 
        alt={alt}
        className="w-full h-full object-cover"
        onError={() => setImageError(true)}
      />
    </div>
  )
}

export default function StickersHubClient({
  initialProducts = [],
  initialShippingOptions,
  initialCms = null,
}: {
  initialProducts?: Product[]
  initialShippingOptions?: MerchantShippingOptionLike[]
  initialCms?: StickersHubCmsSnapshot | null
}) {
  const { _hasHydrated, refreshProducts } = useStore()
  const products = useStorefrontProducts(initialProducts)
  const [isMounted, setIsMounted] = useState(false)
  const { 
    categoryHeroSlides: allCategoryHeroSlides, 
    _hasHydrated: storeHydrated, 
    siteConfigRemoteSynced,
    getActiveCategoryHeroSlides,
    categoryItems,
    getActiveCategoryItems,
    subcategoryItems
  } = useContentStore()
  const contentHydrated = isStorefrontCmsLive(storeHydrated, siteConfigRemoteSynced, Boolean(initialCms))
  
  // 클라이언트에서만 마운트 확인
  useEffect(() => {
    setIsMounted(true)
  }, [])

  // Storefront safety-net: first-time visitors may have empty localStorage products.
  // Fill from published public catalog so /stickers does not show "No search results" incorrectly.
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!isMounted || !_hasHydrated) return
    void import('@/lib/catalogHydration').then((m) => m.fetchPublicCatalogAndApplyIfEmpty())
  }, [isMounted, _hasHydrated])

  // 🆕 상품 업데이트 감지 (Edit Product에서 이미지 변경 시 즉시 반영)
  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const handleProductsUpdate = () => {
      console.log('🔄 [StickersPage] Products updated, refreshing...')
      // Zustand store 강제 새로고침
      refreshProducts()
    }

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'selpic-store') {
        console.log('🔄 [StickersPage] localStorage selpic-store (products) changed, refreshing...')
        refreshProducts()
      }
    }

    // Custom Event 리스너
    window.addEventListener('products-store-updated', handleProductsUpdate)
    // Storage Event 리스너 (다른 탭/페이지에서 변경 시)
    window.addEventListener('storage', handleStorageChange)

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('products-store-updated', handleProductsUpdate)
        window.removeEventListener('storage', handleStorageChange)
      }
    }
  }, [refreshProducts])
  
  // 카테고리 정보 가져오기 (제목, 설명 등)
  const categoryInfo = React.useMemo(() => {
    if (!isMounted || !contentHydrated) {
      const serverCategory = initialCms?.category
      if (serverCategory) {
        return {
          title: `${serverCategory.emoji} ${serverCategory.title}`,
          description: serverCategory.description || 'Express yourself with our premium sticker collection',
          emoji: serverCategory.emoji || '🏷️'
        }
      }
      return {
        title: '🏷️ Stickers',
        description: 'Express yourself with our premium sticker collection',
        emoji: '🏷️'
      }
    }
    const activeCategories = getActiveCategoryItems()
    const stickersCategory = activeCategories.find(cat => cat.linkUrl === '/stickers')
    return {
      title: stickersCategory ? `${stickersCategory.emoji} ${stickersCategory.title}` : '🏷️ Stickers',
      description: stickersCategory?.description || 'Express yourself with our premium sticker collection',
      emoji: stickersCategory?.emoji || '🏷️'
    }
  }, [isMounted, contentHydrated, categoryItems, getActiveCategoryItems, initialCms])
  
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedSubcategory, setSelectedSubcategory] = useState('All')
  const [sortBy, setSortBy] = useState<StorefrontPriceSort>('price-low')
  const [showFilters, setShowFilters] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  
  // 카테고리별 Hero Slide 가져오기 (store 변경 감지)
    const categoryHeroSlides = React.useMemo(() => {
    if (!isMounted || !contentHydrated) {
      return initialCms?.heroSlides ?? []
    }
    
    // allCategoryHeroSlides가 없거나 비어있으면 빈 배열 반환
    if (!allCategoryHeroSlides || !Array.isArray(allCategoryHeroSlides) || allCategoryHeroSlides.length === 0) {
      console.log('⚠️ Stickers page - allCategoryHeroSlides가 비어있습니다.')
      return []
    }
    
    // allCategoryHeroSlides에서 stickers 카테고리만 필터링
    const stickersSlides = allCategoryHeroSlides.filter(slide => {
      const matches = slide && 
        slide.category === 'stickers' && 
        slide.isActive === true
      if (!matches && slide) {
        console.log('🔍 Filtered out slide:', {
          id: slide.id,
          category: slide.category,
          isActive: slide.isActive,
          expectedCategory: 'stickers'
        })
      }
      return matches
    })
    
    // order로 정렬
    const sortedSlides = stickersSlides.sort((a, b) => (a.order || 0) - (b.order || 0))
    
    console.log('🏷️ Stickers page - CategoryHeroSlides:', {
      contentHydrated,
      allCategoryHeroSlidesCount: allCategoryHeroSlides.length,
      allCategoryHeroSlides: allCategoryHeroSlides.map(s => ({ 
        id: s.id, 
        category: s.category, 
        isActive: s.isActive 
      })),
      stickersSlidesCount: sortedSlides.length,
      stickersSlides: sortedSlides.map(s => ({ 
        id: s.id, 
        category: s.category, 
        isActive: s.isActive, 
        order: s.order,
        src: s.src?.substring(0, 50) + '...'
      }))
    })
    
    return sortedSlides
  }, [allCategoryHeroSlides, contentHydrated, isMounted, initialCms])
  
  // 🆕 현재 슬라이드 인덱스 상태 관리
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0)

  const slideText = React.useMemo(() => {
    const currentSlide = categoryHeroSlides[currentSlideIndex] || categoryHeroSlides[0]
    return resolveCategoryHubHeroCopy({
      slideTitle: currentSlide?.title,
      slideSubtitle: currentSlide?.subtitle,
      categoryTitle: categoryInfo.title,
      categoryDescription: categoryInfo.description,
      fallbackTitle: 'Stickers',
    })
  }, [categoryHeroSlides, categoryInfo, currentSlideIndex])

  // 🆕 슬라이드 변경 핸들러
  const handleSlideChange = React.useCallback((index: number) => {
    setCurrentSlideIndex(index)
  }, [])
  
  // categoryHeroSlides 변경 감지 및 강제 업데이트
  useEffect(() => {
    console.log('🔄 Stickers page - categoryHeroSlides changed:', {
      count: categoryHeroSlides.length,
      slides: categoryHeroSlides.map(s => ({
        id: s.id,
        title: s.title || '(empty)',
        subtitle: s.subtitle || '(empty)',
        src: s.src?.substring(0, 50) + '...',
        speed: s.speed,
        direction: s.direction,
        opacity: s.opacity
      }))
    })
    
    // slideText도 함께 로그
    console.log('📝 Stickers page - slideText:', slideText)
  }, [categoryHeroSlides, slideText])
  

  // 스티커 상품만 Filtering
  // 재고가 0인 상품도 표시 (Sold Out으로 표시됨)
  const stickers = products.filter(product => product.category === 'Stickers')
  const availableStickers = stickers
  
  // 서브카테고리 목록
  const subcategories = ['All', ...Array.from(new Set(availableStickers.map(s => s.subcategory).filter(Boolean)))]

  // 서브카테고리 카드 데이터 (Content Store에서 가져오기)
  // subcategoryItems를 직접 구독하여 변경사항이 즉시 반영되도록 함
  const subcategoryCards = React.useMemo(() => {
    if (!isMounted || !contentHydrated) {
      return initialCms?.subcategories ?? []
    }
    
    console.log('📦 SubcategoryItems from store:', subcategoryItems.length, 'items')
    const filtered = subcategoryItems
      .filter(item => {
        const matches = item.category === 'stickers' && item.isActive === true
        if (!matches && item.category === 'stickers') {
          console.log('🚫 Filtered out inactive subcategory:', item.title, 'isActive:', item.isActive)
        }
        return matches
      })
      .sort((a, b) => a.order - b.order)
    
    console.log('✅ Active subcategory cards:', filtered.length, filtered.map(s => s.title))
    return filtered
  }, [isMounted, contentHydrated, subcategoryItems, initialCms])
  
  // 디버깅: subcategoryItems 변경 감지
  useEffect(() => {
    console.log('🔄 SubcategoryItems changed:', {
      count: subcategoryItems.length,
      items: subcategoryItems.map(item => ({
        id: item.id,
        title: item.title,
        category: item.category,
        isActive: item.isActive,
        order: item.order
      }))
    })
  }, [subcategoryItems])

  // 상품 데이터 새로고침
  useEffect(() => {
    if (_hasHydrated) {
      refreshProducts()
      console.log('🔄 Stickers page: 상품 데이터 새로고침됨', stickers.length, '개 스티커')
    }
  }, [_hasHydrated, refreshProducts])

  // 검색·서브카테고리 필터 후 카탈로그 price 기준 정렬 (Mixed Labels 포함)
  const filteredStickers = React.useMemo(() => {
    const filtered = availableStickers.filter((sticker) => {
      const matchesSearch =
        sticker.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        sticker.description.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesSubcategory =
        selectedSubcategory === 'All' || sticker.subcategory === selectedSubcategory
      return matchesSearch && matchesSubcategory
    })
    return sortProductsByCatalogPrice(filtered, sortBy)
  }, [availableStickers, searchTerm, selectedSubcategory, sortBy])

  const handleCustomize = (product: Product) => {
    setSelectedProduct(product)
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setSelectedProduct(null)
  }

  // Hydration 에러 방지: 서버와 클라이언트에서 동일한 구조 렌더링
  // _hasHydrated는 클라이언트에서만 true가 되므로 조건부 렌더링 제거
  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <SeoProductJsonLd
        pageName="Stickers"
        pagePath="/stickers"
        initialShippingOptions={initialShippingOptions}
        products={filteredStickers.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          image: p.image,
          price: p.price,
          category: p.category,
          subcategory: p.subcategory,
          shippingClass: p.shippingClass,
          shippingWeightGrams: p.shippingWeightGrams,
          brand: (p as any).brand,
          inStock: p.inStock,
          stockQuantity: p.stockQuantity,
          rating: p.rating,
          reviews: p.reviews
        }))}
      />
      
      <CategoryCharcoalHero
        slides={categoryHeroSlides}
        title={slideText.title}
        subtitle={slideText.subtitle}
        onSlideChange={handleSlideChange}
      />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* 스티커 카테고리 네비게이션 */}
        {/* Subcategories Section - Loaded from Content Store */}
        {subcategoryCards.length > 0 && (
          <div className="mb-8">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {subcategoryCards.map((subcategory) => (
                <Link 
                  key={subcategory.id}
                  href={getStickersSubcategoryHref(subcategory)}
                  className="group bg-white rounded-xl p-6 text-center hover:shadow-lg transition-all duration-300 border border-gray-200 hover:border-blue-300"
                >
                  <div className="text-4xl mb-3">
                    {subcategory.imageUrl ? (
                      <SubcategoryImageDisplay 
                        src={subcategory.imageUrl}
                        emoji={subcategory.emoji}
                        alt={subcategory.title}
                      />
                    ) : (
                      subcategory.emoji || '📝'
                    )}
                  </div>
                  <h3 className="font-semibold text-gray-900 mb-1">{subcategory.title}</h3>
                  <p className="text-sm text-gray-600">{subcategory.description}</p>
                  <ArrowRight className="w-4 h-4 mx-auto mt-2 text-gray-400 group-hover:text-blue-600" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Search + Filter — same shell as Market S /hot-goods (Stickers subcategory options kept) */}
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row gap-4 mb-6">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Search stickers..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center px-4 py-3 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              <Filter className="w-5 h-5 mr-2" />
              Filter
            </button>
          </div>

          {showFilters && (
            <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 mb-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Subcategory</label>
                  <select
                    value={selectedSubcategory}
                    onChange={(e) => setSelectedSubcategory(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    {subcategories.map((subcategory) => (
                      <option key={subcategory} value={subcategory}>
                        {subcategory}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Sort By</label>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as StorefrontPriceSort)}
                    aria-label="Sort products"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="price-low">Price: Low to High</option>
                    <option value="price-high">Price: High to Low</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 스티커 목록 */}
        <div className="mb-8">

          {filteredStickers.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center mx-auto mb-4">
                <Search size={32} className="text-gray-400" />
              </div>
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                No search results
              </h3>
              <p className="text-gray-600">
                Try different search terms or filters
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {filteredStickers.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onCustomize={handleCustomize}
                  imageLayout="full"
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 커스터마이징 모달 */}
      {selectedProduct && (
        <CustomizationModal
          product={selectedProduct}
          isOpen={isModalOpen}
          onClose={handleCloseModal}
        />
      )}
    </div>
  )
}
