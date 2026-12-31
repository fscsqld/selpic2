import { limitedEditionNote } from '@/lib/productCardMerchBadges'

/** Admin-entered limited edition text. Renders nothing when unset. */
export default function LimitedEditionNote({
  product,
  className = 'mb-4',
}: {
  product: { isLimitedEdition?: boolean; limitedEditionText?: string } | null | undefined
  className?: string
}) {
  const text = limitedEditionNote(product)
  if (!text) return null
  return (
    <p
      className={`rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 whitespace-pre-line break-words ${className}`}
    >
      {text}
    </p>
  )
}
