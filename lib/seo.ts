import type { Metadata } from 'next'
import { getPublicSiteUrl } from '@/lib/publicSiteUrl'

const SITE_URL = getPublicSiteUrl()
const DEFAULT_OG_IMAGE = `${SITE_URL}/images/og-default.webp`

type PublicSeoInput = {
  path: string
  title: string
  description: string
  keywords?: string[]
  robots?: { index: boolean; follow?: boolean }
}

/** Utility, test, and token pages: crawlable so Google can see the noindex. */
export function buildNoindexMetadata(path: string, title: string, description: string): Metadata {
  return buildPublicMetadata({ path, title, description, robots: { index: false, follow: false } })
}

export function buildPublicMetadata(input: PublicSeoInput): Metadata {
  const canonical = `${SITE_URL}${input.path.startsWith('/') ? input.path : `/${input.path}`}`
  const title = `${input.title} | Selpic`
  const keywords = input.keywords || []

  return {
    /** absolute — root layout uses `title.template` `%s | Selpic`; avoid "… | Selpic | Selpic". */
    title: { absolute: title },
    description: input.description,
    keywords,
    alternates: { canonical },
    openGraph: {
      title,
      description: input.description,
      url: canonical,
      siteName: 'Selpic',
      locale: 'en_AU',
      type: 'website',
      images: [
        {
          url: DEFAULT_OG_IMAGE,
          width: 1344,
          height: 756,
          alt: 'Selpic — custom name labels and K-beauty Australia',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: input.description,
      images: [DEFAULT_OG_IMAGE],
    },
    ...(input.robots
      ? {
          robots: {
            index: input.robots.index,
            follow: input.robots.follow !== false,
          },
        }
      : {}),
  }
}
