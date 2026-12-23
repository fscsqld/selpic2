import { readStorefrontSectionContent } from '@/lib/server/readStorefrontCmsSnapshot'
import RefundClient from './RefundClient'

export default async function RefundPage() {
  const initialContent = await readStorefrontSectionContent('refund')
  return <RefundClient initialContent={initialContent} />
}
