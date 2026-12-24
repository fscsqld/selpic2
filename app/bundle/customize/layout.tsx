import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import GoogleFontsLinks from '@/components/GoogleFontsLinks'
import {
  getStickerGoogleFontsUrls,
  STICKER_NOTO_FALLBACK_BUNDLE_URL,
} from '@/lib/fontList'

/** Bundle customize is a tooling surface — dedicated title, noindex. */
export const metadata: Metadata = buildPublicMetadata({
  path: '/bundle/customize',
  title: 'Bundle Customization',
  description:
    'Customize each item in your Selpic bundle with different text, font, and colour before adding it to cart.',
  keywords: ['bundle customization', 'custom stickers', 'Selpic'],
  robots: { index: false, follow: true },
})

export default function BundleCustomizeLayout({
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
