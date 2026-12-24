/** Visible catalog copy: 1 review, 2 reviews. Does not invent ratings. */
export function formatReviewCountLabel(count: unknown): string {
  const numeric = typeof count === 'number' ? count : Number(count)
  const safe = Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric)) : 0
  return safe === 1 ? '1 review' : `${safe} reviews`
}
