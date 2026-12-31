import { readStorefrontSectionContent } from '@/lib/server/readStorefrontCmsSnapshot'
import RefundClient from './RefundClient'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export default async function RefundPage() {
  const initialContent = await readStorefrontSectionContent('refund')
  return <RefundClient initialContent={initialContent} />
}
