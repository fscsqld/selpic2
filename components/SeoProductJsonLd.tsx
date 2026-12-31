'use client'

import { useEffect, useMemo, useState } from 'react'
import { useContentStore } from '@/lib/contentStore'
import {
  buildMerchantOfferFields,
  type MerchantShippingOptionLike,
} from '@/lib/seo/merchantListingJsonLd'
import { pickJsonLdShippingOptions } from '@/lib/seo/jsonLdShippingOptions'
import { schemaOrgOfferAvailability } from '@/lib/seo/schemaOfferAvailability'

type SeoProduct = {
  id?: string
  name?: string
  description?: string
  image?: string
  price?: number
  category?: string
  subcategory?: string
  isHotGoods?: boolean
  shippingClass?: 'letter' | 'parcel'
  shippingWeightGrams?: number
  shippingThicknessMm?: number
  brand?: string
  inStock?: boolean
  stockQuantity?: number
  salesMode?: 'in_stock' | 'preorder' | 'coming_soon'
  preorderSupplierConfirmed?: boolean
  preorderShipsFrom?: string
  preorderClosesAt?: string
  preorderMaxQty?: number
  preorderSoldCount?: number
  rating?: number
  reviews?: number
}

function toAbsoluteUrl(baseUrl: string, maybeUrl?: string): string | undefined {
  if (!maybeUrl) return undefined
  if (maybeUrl.startsWith('http://') || maybeUrl.startsWith('https://')) return maybeUrl
  const normalizedBase = baseUrl.replace(/\/$/, '')
  const normalizedPath = maybeUrl.startsWith('/') ? maybeUrl : `/${maybeUrl}`
  return `${normalizedBase}${normalizedPath}`
}

export default function SeoProductJsonLd({
  pageName,
  pagePath,
  products,
  initialShippingOptions,
}: {
  pageName: string
  pagePath: string
  products: SeoProduct[]
  initialShippingOptions?: MerchantShippingOptionLike[]
}) {
  const storeShippingOptions = useContentStore((s) => s.shippingOptions)
  const siteConfigRemoteSynced = useContentStore((s) => s.siteConfigRemoteSynced)
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])
  const shippingOptions = pickJsonLdShippingOptions(
    mounted && siteConfigRemoteSynced,
    storeShippingOptions,
    initialShippingOptions
  )
  const json = useMemo(() => {
    const raw = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.selpic.com.au').replace(/\/$/, '')
    let siteUrl = raw
    try {
      const u = new URL(raw)
      if (u.hostname === 'selpic.com.au') u.hostname = 'www.selpic.com.au'
      u.protocol = 'https:'
      siteUrl = u.origin
    } catch {
      siteUrl = 'https://www.selpic.com.au'
    }
    const pageUrl = `${siteUrl}${pagePath.startsWith('/') ? pagePath : `/${pagePath}`}`

    const itemListElement = (products || [])
      .filter((p) => p && p.name && typeof p.price === 'number')
      .slice(0, 50)
      .map((p, idx) => {
        const productUrl = `${siteUrl}/products/${p.id || idx + 1}`
        const imageUrl = toAbsoluteUrl(siteUrl, p.image)
        return {
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'Product',
            name: p.name,
            description: p.description || `${p.name} by Selpic`,
            ...(imageUrl ? { image: [imageUrl] } : {}),
            ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
            category: p.category || pageName,
            url: productUrl,
            offers: {
              '@type': 'Offer',
              priceCurrency: 'AUD',
              price: Number(p.price).toFixed(2),
              availability: schemaOrgOfferAvailability(p),
              url: productUrl,
              ...buildMerchantOfferFields(
                {
                  category: p.category,
                  subcategory: p.subcategory,
                  isHotGoods: p.isHotGoods,
                  shippingClass: p.shippingClass,
                  shippingWeightGrams: p.shippingWeightGrams,
                  shippingThicknessMm: p.shippingThicknessMm,
                  price: p.price,
                  name: p.name,
                  salesMode: p.salesMode,
                  preorderSupplierConfirmed: p.preorderSupplierConfirmed,
                  preorderShipsFrom: p.preorderShipsFrom,
                  preorderClosesAt: p.preorderClosesAt,
                  preorderMaxQty: p.preorderMaxQty,
                  preorderSoldCount: p.preorderSoldCount
                },
                shippingOptions
              )
            },
            ...(typeof p.rating === 'number' && typeof p.reviews === 'number' && p.reviews > 0
              ? {
                  aggregateRating: {
                    '@type': 'AggregateRating',
                    ratingValue: Number(p.rating).toFixed(1),
                    reviewCount: Math.max(1, Math.floor(p.reviews))
                  }
                }
              : {})
          }
        }
      })

    const payload = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: pageName,
          url: pageUrl,
          isPartOf: {
            '@type': 'WebSite',
            name: 'Selpic',
            url: siteUrl
          }
        },
        {
          '@type': 'ItemList',
          name: `${pageName} Product List`,
          numberOfItems: itemListElement.length,
          itemListElement
        }
      ]
    }

    return JSON.stringify(payload)
  }, [pageName, pagePath, products, shippingOptions])

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
}
