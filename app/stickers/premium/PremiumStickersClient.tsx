'use client'

import { useContentStore } from '@/lib/contentStore'
import Header from '@/components/Header'
import ProductCard from '@/components/ProductCard'
import { useMemo, useState, useEffect } from 'react'
import { sortProductsByCatalogPrice } from '@/lib/storefrontProductSort'
import { findStickersSubcategoryTitle, productMatchesStickersSubcategorySlug } from '@/lib/stickersSubcategoryHref'
import { useStorefrontProducts } from '@/lib/useStorefrontProducts'
import type { Product } from '@/lib/store'
import { isStorefrontCmsLive } from '@/lib/storefrontSectionContent'

export default function PremiumStickersClient({
  initialProducts = [],
  initialCollection = null,
}: {
  initialProducts?: Product[]
  initialCollection?: { title?: string; pageTitle: string; pageSubtitle: string } | null
}) {
  const products = useStorefrontProducts(initialProducts)
  const { subcategoryItems, _hasHydrated: storeHydrated, siteConfigRemoteSynced } = useContentStore()
  const contentHydrated = isStorefrontCmsLive(storeHydrated, siteConfigRemoteSynced, Boolean(initialCollection))
  const [isMounted, setIsMounted] = useState(false)
  
  useEffect(() => {
    setIsMounted(true)
  }, [])
  
  const cmsSubcategoryTitle = (isMounted && contentHydrated ? findStickersSubcategoryTitle(subcategoryItems, 'premium') : initialCollection?.title || '')
  const premiumStickers = useMemo(
    () =>
      sortProductsByCatalogPrice(
        products.filter(
          (product) =>
            product.category === 'Stickers' &&
            productMatchesStickersSubcategorySlug(product.subcategory, 'premium', cmsSubcategoryTitle)
        ),
        'price-low'
      ),
    [products, cmsSubcategoryTitle]
  )

  // Content Store에서 서브카테고리 정보 가져오기
  const subcategoryInfo = isMounted && contentHydrated
    ? subcategoryItems.find(item => item.linkUrl === '/stickers/premium')
    : initialCollection

  const pageTitle = subcategoryInfo?.pageTitle || '✨ Premium Stickers'
  const pageSubtitle = subcategoryInfo?.pageSubtitle || `Premium stickers made with high-quality materials and special designs. Perfect choice for special moments. (${premiumStickers.length} products)`

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* 페이지 헤더 */}
        <div className="mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">{pageTitle}</h1>
            <p className="text-gray-600">
              {pageSubtitle}
            </p>
          </div>
        </div>

        {/* 상품 목록 — ProductCard로 이미지 크기 통일 (max 240×240px) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {premiumStickers.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>

        {premiumStickers.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">No premium stickers available.</p>
          </div>
        )}
      </div>
    </div>
  )
}
