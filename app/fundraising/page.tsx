import { loadFundraisingSettingsFromDb } from '@/lib/fundraising/persistence'
import { loadPublicFundraisingRates } from '@/lib/fundraising/publicRates'
import FundraisingClient from './FundraisingClient'

/** Keep the page prerendered; saving Admin settings revalidates it immediately. */
export const revalidate = 300

export default async function FundraisingPage() {
  const rates = await loadPublicFundraisingRates(() => loadFundraisingSettingsFromDb({ strict: true }))
  return <FundraisingClient rates={rates} />
}
