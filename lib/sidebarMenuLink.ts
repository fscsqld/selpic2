/** Destination for a sidebar menu link. http(s) URLs stay external; anything else is a site path. */
export function resolveSidebarMenuHref(path: string | null | undefined): { href: string; external: boolean } | null {
  let href = (path || '').trim()
  if (!href) return null
  if (/^https?:\/\//i.test(href)) return { href, external: true }
  if (!href.startsWith('/')) href = `/${href}`
  if (href.includes('#app/')) href = href.replace('#app/', '/')
  if (href.includes('/page.tsx')) href = href.replace('/page.tsx', '')
  return { href, external: false }
}

/** Emoji icons are stored as the character itself; lucide icons use ASCII names. */
export function isEmojiSidebarIcon(icon: string | null | undefined): boolean {
  return /[^\x00-\x7F]/.test((icon || '').trim())
}
