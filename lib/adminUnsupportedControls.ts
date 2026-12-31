/**
 * Admin controls that only saved in the browser (or were ignored by the storefront).
 * They stay hidden until a server-backed implementation exists. Stored data is untouched.
 */
export const ADMIN_UNSUPPORTED_CONTROLS: Record<
  'postingPermission' | 'addUser' | 'communityCategories' | 'emailNotificationPrefs',
  boolean
> = {
  postingPermission: false,
  addUser: false,
  communityCategories: false,
  emailNotificationPrefs: false,
}

export type AdminCommunityLoadState = 'loading' | 'remote' | 'local' | 'failed'

/** Mirrors the public community page: only non-production builds may use local posts. */
export function adminCommunityFallbackState(nodeEnv: string | undefined): AdminCommunityLoadState {
  return nodeEnv === 'production' ? 'failed' : 'local'
}

/** Returns an error message when a community write must be blocked. */
export function adminCommunityWriteBlock(state: AdminCommunityLoadState): string | null {
  if (state === 'remote' || state === 'local') return null
  if (state === 'loading') return 'Community posts are still loading. Please wait a moment and try again.'
  return 'Community posts could not be loaded from the server, so nothing was saved. Reload the page and try again.'
}
