import { readStorefrontSectionContent } from '@/lib/server/readStorefrontCmsSnapshot'
import AboutClient from './AboutClient'

export default async function AboutPage() {
  const initialContent = await readStorefrontSectionContent('about')
  return <AboutClient initialContent={initialContent} />
}
