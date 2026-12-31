import { readStorefrontSectionContent } from '@/lib/server/readStorefrontCmsSnapshot'
import AboutClient from './AboutClient'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export default async function AboutPage() {
  const initialContent = await readStorefrontSectionContent('about')
  return <AboutClient initialContent={initialContent} />
}
