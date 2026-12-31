import { readStorefrontSectionContent } from '@/lib/server/readStorefrontCmsSnapshot'
import TermsClient from './TermsClient'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export default async function TermsPage() {
  const initialContent = await readStorefrontSectionContent('terms')
  return <TermsClient initialContent={initialContent} />
}
