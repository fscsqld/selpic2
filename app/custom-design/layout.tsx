import type { Metadata } from 'next'
import { buildPublicMetadata } from '@/lib/seo'
import GoogleFontsLinks from '@/components/GoogleFontsLinks'
import {
  getStickerGoogleFontsUrls,
  STICKER_NOTO_FALLBACK_BUNDLE_URL,
} from '@/lib/fontList'

export const metadata: Metadata = buildPublicMetadata({
  path: '/custom-design',
  title: 'Custom Design Studio',
  description:
    'Personalise Selpic name stickers in Custom Design Studio and preview your proof before you buy.',
  keywords: ['custom design studio', 'custom design', 'sticker artwork help', 'design to print'],
})

export default function CustomDesignLayout({ children }: { children: React.ReactNode }) {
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
