'use client'

import type { ReactNode } from 'react'
import { adminEffectiveInStock, hasNumericStockQuantity, stockFollowsSalesMode } from '@/lib/adminProductForm'

type Props = {
  product: { inStock?: boolean; stockQuantity?: number; salesMode?: unknown; category?: string; isHotGoods?: boolean }
  /** Legacy checkbox, used only when the product has no numeric quantity. */
  children?: ReactNode
  /** Where to edit quantity when this form has no quantity input. */
  editHint?: string
}

export default function AdminStockStatus({ product, children, editHint }: Props) {
  if (!hasNumericStockQuantity(product)) return <>{children}</>
  const inStock = adminEffectiveInStock(product)
  return (
    <div>
      <div className="flex items-center gap-2 text-sm text-gray-900">
        <span>Stock status:</span>
        <span
          className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${
            inStock ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
          }`}
        >
          {inStock ? 'In Stock' : 'Out of Stock'} ({Math.max(0, product.stockQuantity as number)})
        </span>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        {stockFollowsSalesMode(product)
          ? 'Customer availability follows the sales mode (Pre-order / Coming soon) for this product.'
          : `Controlled by stock quantity. 0 shows as out of stock. ${editHint || ''}`.trim()}
      </p>
    </div>
  )
}
