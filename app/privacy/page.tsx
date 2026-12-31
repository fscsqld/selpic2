import { readStorefrontSectionContent } from '@/lib/server/readStorefrontCmsSnapshot'
import PrivacyClient from './PrivacyClient'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export default async function PrivacyPage() {
  const initialContent = await readStorefrontSectionContent('privacy')
  return <PrivacyClient initialContent={initialContent} />
}
