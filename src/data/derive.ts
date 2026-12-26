import { ROTATION, type Orientation } from '../ephemeris/rotation.ts'
import { DEG, type Vec3, angleBetween } from '../ephemeris/vec.ts'
import { CLASS_NAMES, MEASURED_KM } from './catalogue.ts'
import { FACTS, type Basis } from './facts.ts'
import type { Body } from './types.ts'

const G = 6.6743e-11

export interface Quantity { value: number; basis: Basis; source: string }

const PCK = 'IAU Working Group constants, NAIF PCK00011'
const GMDE = 'JPL gravity solutions, NAIF gm_de440'
const SBDB = 'JPL Small-Body Database'

/** Masses of dwarf planets from the orbits of their moons, km^3/s^2. */
const MOON_WEIGHED: Record<string, [gm: number, source: string]> = {
  eris: [1108, 'Brown & Schaller 2007, from the orbit of Dysnomia'],
  haumea: [267.4, 'Ragozzine & Brown 2009, from the orbits of its moons'],
}

export const isMinor = (b: Body) => b.minor === true

export function bodyGm(b: Body): Quantity | null {
  const known = MOON_WEIGHED[b.id]
  if (known) return { value: known[0], basis: 'measured', source: known[1] }
  if (b.gm) return { value: b.gm, basis: 'measured', source: b.small ? SBDB : GMDE }
  return null
}

/** Everything that follows from size and gravity. Missing inputs give missing results, never guesses. */
export function physical(b: Body) {
  const [x, y, z] = b.radii
  const round = Math.max(x, y, z) / Math.min(x, y, z) < 1.15
  const meanKm = Math.cbrt(x * y * z)
  const sizeBasis: Basis = b.radiusEstimated ? 'estimated' : 'measured'
  const sizeSource = MEASURED_KM[b.id]?.[1] ?? (b.radiusEstimated ? (b.small ? `${SBDB}: from brightness, assuming how reflective it is` : 'JPL satellite tables or typical size for its group') : b.small ? SBDB : PCK)
  const gm = bodyGm(b)
  const mass = gm && { ...gm, value: (gm.value * 1e9) / G }
  const volume = (4 / 3) * Math.PI * meanKm ** 3 * 1e9
  const derived = (value: number): Quantity | null => gm && { value, basis: b.radiusEstimated ? 'estimated' : gm.basis, source: `Computed from mass and size (${gm.source})` }
  return {
    round, meanKm, size: { value: meanKm * 2, basis: sizeBasis, source: sizeSource } as Quantity, axes: [2 * x, 2 * y, 2 * z] as const, mass,
    density: b.small?.density ? { value: b.small.density * 1000, basis: 'measured' as Basis, source: SBDB } : mass && derived(mass.value / volume),
    gravity: gm && derived((gm.value / x ** 2) * 1000),
    escape: gm && derived(Math.sqrt((2 * gm.value) / x)),
  }
}

export type Physical = ReturnType<typeof physical>

/** Signed sidereal rotation in hours; negative turns east to west. Null when unknown. */
export function rotationHours(b: Body, orbitDays?: number): Quantity | null {
  if (b.spin.kind === 'earth') return { value: 23.9344696, basis: 'measured', source: PCK }
  if (b.spin.kind === 'iau') { const w = ROTATION[b.id]?.pm?.[1]; return w ? { value: (360 / w) * 24, basis: 'measured', source: PCK } : null }
  if (b.spin.kind === 'locked') return orbitDays ? { value: orbitDays * 24, basis: 'modelled', source: 'Assumed to keep one face toward its planet, as large moons do' } : null
  if (b.spin.hours > 1e6 || b.id === 'hyperion') return null
  return { value: b.spin.hours, basis: 'measured', source: b.small ? SBDB : 'Published light curves' }
}

/** Angle between the spin axis and the pole of the orbit, using the direction of spin. */
export function axialTilt(b: Body, o: Orientation, orbitNormal: Vec3): number | null {
  if (b.spin.kind !== 'iau' && b.spin.kind !== 'earth') return null
  const a = angleBetween(o.z, orbitNormal) / DEG
  return (rotationHours(b)?.value ?? 1) < 0 ? 180 - a : a
}

export const NEEDS_ARTICLE = new Set(['sun', 'moon'])

export function typeOf(b: Body): string {
  const f = FACTS[b.id]
  if (f) return f.type
  if (b.small) return CLASS_NAMES[b.small.class] ?? 'Small body'
  if (b.kind === 'moon') return b.minor ? 'Small moon' : 'Moon'
  if (b.kind === 'probe') return 'Spacecraft'
  return b.kind === 'dwarf' ? 'Dwarf planet' : b.kind[0].toUpperCase() + b.kind.slice(1)
}

/** How far to trust where it is drawn. */
export function positionNote(b: Body, ms: number, tested: [number, number]): string {
  const inside = ms >= tested[0] && ms <= tested[1]
  if (!inside) return 'This date is outside the range checked against JPL Horizons, so the position is extrapolated.'
  if (b.motion.kind === 'elements') return 'Computed from one set of JPL elements without planetary pulls. Good near the present, less so decades away.'
  if (b.motion.kind === 'track') return 'Follows the JPL trajectory of the spacecraft.'
  if (b.errorDeg === undefined) return ''
  const e = b.errorDeg
  const size = e < 1 / 60 ? `${(e * 3600).toFixed(0)} arcseconds` : e < 1 ? `${(e * 60).toFixed(e < 0.1 ? 1 : 0)} arcminutes` : `${e.toFixed(1)}°`
  return `Largest difference found from JPL Horizons: ${size}${b.parent ? `, seen from its planet` : ', seen from the Sun'}.`
}
