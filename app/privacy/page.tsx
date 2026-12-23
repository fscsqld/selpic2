import { readStorefrontSectionContent } from '@/lib/server/readStorefrontCmsSnapshot'
import PrivacyClient from './PrivacyClient'

export default async function PrivacyPage() {
  const initialContent = await readStorefrontSectionContent('privacy')
  return <PrivacyClient initialContent={initialContent} />
}
