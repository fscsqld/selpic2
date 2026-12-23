import { readStorefrontSectionContent } from '@/lib/server/readStorefrontCmsSnapshot'
import TermsClient from './TermsClient'

export default async function TermsPage() {
  const initialContent = await readStorefrontSectionContent('terms')
  return <TermsClient initialContent={initialContent} />
}
