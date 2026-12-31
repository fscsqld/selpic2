import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import { readJsonLdShippingOptions } from '@/lib/server/readJsonLdShippingOptions'
import { buildProductBrowseLinks } from '@/lib/seo/productSeo'
import ProductDetailClient from './ProductDetailClient'

type Props = {
  params: Promise<{ id: string }>
}

export default async function ProductDetailPage({ params }: Props) {
  const { id } = await params
  const [catalog, initialShippingOptions] = await Promise.all([
    readStorefrontCatalogProducts(),
    readJsonLdShippingOptions(),
  ])
  const initialProduct = catalog.find((p) => p.id === id) ?? null
  return (
    <ProductDetailClient
      initialProduct={initialProduct}
      initialShippingOptions={initialShippingOptions}
      browseLinks={buildProductBrowseLinks(initialProduct, catalog)}
    />
  )
}
