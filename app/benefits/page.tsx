import { readStorefrontBenefitsCms } from '@/lib/server/readStorefrontCmsSnapshot'
import BenefitsClient from './BenefitsClient'

/** Refresh prerendered HTML hourly so crawlers see Admin edits without a deploy. */
export const revalidate = 3600

export default async function BenefitsPage() {
  const initialCms = await readStorefrontBenefitsCms()
  return <BenefitsClient initialCms={initialCms} />
}
