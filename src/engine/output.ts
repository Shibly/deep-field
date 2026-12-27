import { type N, t } from './shading.ts'

/** Times brighter than paper white the brightest light may get. One on an ordinary screen, where nothing changes. */
export const peak: { value: number } = t.uniform(1)

/** How far above white an HDR screen is asked to go when it does not say what it can do. */
const TYPICAL_PEAK = 4
const wide = () => matchMedia('(dynamic-range: high)')

/** Whether the screen under the window can show light brighter than white right now. */
export const screenIsHdr = () => typeof matchMedia === 'function' && wide().matches
export function onScreenChange(run: () => void): () => void {
  const q = wide()
  q.addEventListener('change', run)
  return () => q.removeEventListener('change', run)
}

export function setHdr(on: boolean) {
  const known = (screen as { highDynamicRangeHeadroom?: number }).highDynamicRangeHeadroom
  peak.value = on ? Math.max(1.5, Math.min(8, known && known > 1 ? known : TYPICAL_PEAK)) : 1
}

/**
 * Turns scene light into screen light. Up to white the picture is the same on every screen; light above
 * it is squeezed into white on an ordinary screen and climbs smoothly toward `peak` on an HDR one.
 */
export function toScreen(color: N): N {
  const c = t.max(color.rgb, 0).toVar()
  const sdr = t.acesFilmicToneMapping(c, 1)
  const over = t.max(t.max(c.r, t.max(c.g, c.b)).sub(0.85), 0)
  const room = t.max((peak as N).sub(1), 1e-4)
  const lift = t.float(1).sub(t.exp(over.mul(-0.42).div(room))).mul(room)
  const out = t.sRGBTransferOETF(sdr.mul(lift.add(1)))
  // Half a step of fixed noise hides bands in dark gradients.
  const grain = t.interleavedGradientNoise(t.screenCoordinate).sub(0.5).div(255)
  return t.vec4(t.max(out.add(grain), 0), 1)
}
