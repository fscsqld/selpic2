import 'server-only'

import { readCmsShippingConfig } from '@/lib/server/cmsShippingConfig'
import type { MerchantShippingOptionLike } from '@/lib/seo/merchantListingJsonLd'

/** Live Admin shipping list for JSON-LD first HTML. */
export async function readJsonLdShippingOptions(): Promise<MerchantShippingOptionLike[]> {
  const cfg = await readCmsShippingConfig()
  return cfg.shippingOptions
}
