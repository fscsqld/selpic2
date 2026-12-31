import type { Metadata } from 'next'
import GoogleFontsLinks from '@/components/GoogleFontsLinks'
import {
  getStickerGoogleFontsUrls,
  STICKER_NOTO_FALLBACK_BUNDLE_URL,
} from '@/lib/fontList'
import { buildPublicMetadata } from '@/lib/seo'
import { readStorefrontCmsNav } from '@/lib/server/readStorefrontCmsSnapshot'
import { shouldNoindexStickersCollection } from '@/lib/stickersCollectionSeo'

export async function generateMetadata(): Promise<Metadata> {
  const nav = await readStorefrontCmsNav({ keepLastGood: true })
  return buildPublicMetadata({
  path: '/stickers/custom',
  title: 'Bespoke Custom Stickers',
  description:
    'Request bespoke custom stickers and labels with Selpic — tailored sizes, artwork support, and quality print for Australian schools and brands.',
  keywords: ['bespoke stickers', 'custom labels', 'custom sticker printing', 'Selpic'],
  robots: shouldNoindexStickersCollection('custom', nav.subcategoryItems)
    ? { index: false, follow: true }
    : undefined,
  })
}

/** Bespoke sticker custom flow — same Font 1–7 CDN set as stickers/customize. */
export default function StickersCustomLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <GoogleFontsLinks
        hrefs={getStickerGoogleFontsUrls()}
        extraHrefs={[STICKER_NOTO_FALLBACK_BUNDLE_URL]}
      />
      {children}
    </>
  )
}
