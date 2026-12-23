import type { MerchantShippingOptionLike } from '@/lib/seo/merchantListingJsonLd'

/**
 * First HTML / first paint must use the server CMS list so Google sees Admin prices.
 * After mount, follow the live content store.
 */
export function pickJsonLdShippingOptions(
  mounted: boolean,
  storeOptions: MerchantShippingOptionLike[] | null | undefined,
  initialOptions: MerchantShippingOptionLike[] | null | undefined
): MerchantShippingOptionLike[] | undefined {
  const initial = Array.isArray(initialOptions) && initialOptions.length > 0 ? initialOptions : undefined
  const store = Array.isArray(storeOptions) && storeOptions.length > 0 ? storeOptions : undefined
  if (!mounted) return initial ?? store
  return store ?? initial
}
