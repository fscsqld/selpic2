/** Speed and opacity helpers for category background slides. */

type SlideSetting = 'speed' | 'opacity'
type DeviceSettings = { speed?: number; opacity?: number }

/** The storefront prefers per-device values, so a main slider change must reach every device. */
export function applyMainSlideSetting<T extends { responsive: Record<string, DeviceSettings> }>(
  form: T,
  field: SlideSetting,
  value: number
): T {
  const responsive = Object.fromEntries(
    Object.entries(form.responsive || {}).map(([device, settings]) => [device, { ...settings, [field]: value }])
  )
  return { ...form, [field]: value, responsive } as T
}

/**
 * The fade keyframes animate opacity and override an inline value on the same element.
 * Below full opacity the animation moves to a child layer. At full opacity the markup stays unchanged.
 */
export function needsSeparateFadeLayer(effect: string | undefined, opacity: number): boolean {
  return effect === 'fade' && Number.isFinite(opacity) && opacity < 1
}
