import type { Elements } from '../ephemeris/kepler.ts'
import type { Body } from './types.ts'

/** Returns the first problem with a set of orbital elements, or null. Nothing invalid is ever drawn. */
export function validateElements(el: Elements): string | null {
  for (const [k, v] of Object.entries(el)) if (typeof v !== 'number' || !Number.isFinite(v)) return `${k} is missing`
  if (el.e < 0 || el.e > 10) return `eccentricity ${el.e} is impossible`
  if (el.q <= 0 || el.q > 2000) return `perihelion ${el.q} au is out of range`
  if (el.i < 0 || el.i > 180) return `inclination ${el.i} is out of range`
  if (Math.abs(el.node) > 360 || Math.abs(el.peri) > 360) return 'angle out of range'
  return null
}

export function validateBody(b: Body, known: (id: string) => boolean): string[] {
  const out: string[] = []
  if (!b.id || !b.name) out.push('needs an id and a name')
  if (b.radii.some((r) => !(r > 0) || r > 700_000)) out.push(`radius ${b.radii} is out of range`)
  if (b.gm !== undefined && !(b.gm > 0)) out.push('gravitational parameter must be positive')
  if (b.parent && !known(b.parent)) out.push(`parent ${b.parent} is unknown`)
  if (b.motion.kind === 'elements') { const p = validateElements(b.motion.elements); if (p) out.push(p) }
  if (b.motion.kind === 'table') for (const [, e, q, i, node, peri, tp] of b.motion.table) { const p = validateElements({ e, q, i, node, peri, tp }); if (p) { out.push(p); break } }
  if (b.gm && b.kind !== 'star') {
    // Mass over volume catches unit mistakes: real bodies lie between ice foam and iron.
    const density = (b.gm * 1e9) / 6.6743e-11 / ((4 / 3) * Math.PI * b.radii[0] * b.radii[1] * b.radii[2] * 1e9)
    if (density < 150 || density > 9000) out.push(`density ${density.toFixed(0)} kg/m3 is impossible`)
  }
  return out
}
