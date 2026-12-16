import { readStorefrontCatalogProducts } from '@/lib/server/readStorefrontCatalogProducts'
import ProductDetailClient from './ProductDetailClient'

type Props = {
  params: Promise<{ id: string }>
}

export default async function ProductDetailPage({ params }: Props) {
  const { id } = await params
  const catalog = await readStorefrontCatalogProducts()
  const initialProduct = catalog.find((p) => p.id === id) ?? null
  return <ProductDetailClient initialProduct={initialProduct} />
}
