import { type AstroTime, RotateVector, Rotation_EQD_EQJ, SiderealTime, Vector } from 'astronomy-engine'
import rotationData from '../data/generated/rotation.json' with { type: 'json' }
import { DEG, J2000, type Vec3, cross, eqToEcl, norm, scale } from './vec.ts'

/** Body-fixed axes in the J2000 ecliptic frame: x through longitude 0, z through the north pole. */
export interface Orientation { x: Vec3; y: Vec3; z: Vec3 }

interface RotationEntry {
  naif: number
  radii?: number[]
  gm?: number
  ra?: number[]
  dec?: number[]
  pm?: number[]
  /** [right ascension, declination, prime meridian amplitudes, then the phase polynomial], degrees. */
  terms?: number[][]
}
export const ROTATION = rotationData as Record<string, RotationEntry>

const poly = (c: number[], t: number) => c.reduceRight((s, x) => s * t + x, 0)

export function fromPoleAndMeridian(raDeg: number, decDeg: number, wDeg: number): Orientation {
  const [ra, dec, w] = [raDeg * DEG, decDeg * DEG, wDeg * DEG]
  const z: Vec3 = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]
  // Node of the body equator on the ICRF equator, then rotated by W along the equator.
  const n: Vec3 = [-Math.sin(ra), Math.cos(ra), 0]
  const m = cross(z, n)
  const x: Vec3 = [0, 1, 2].map((i) => n[i] * Math.cos(w) + m[i] * Math.sin(w)) as Vec3
  const [X, Z] = [eqToEcl(x), eqToEcl(z)]
  return { x: X, y: cross(Z, X), z: Z }
}

/** IAU rotation model (WGCCRE, from NAIF PCK00011). Undefined when the IAU gives none. */
export function iauOrientation(id: string, jdTt: number): Orientation | undefined {
  const r = ROTATION[id]
  if (!r?.ra || !r.dec || !r.pm) return undefined
  const d = jdTt - J2000
  const T = d / 36525
  let ra = poly(r.ra, T), dec = poly(r.dec, T), w = poly(r.pm, d)
  for (const [a, b, c, ...phase] of r.terms ?? []) {
    const angle = poly(phase, T) * DEG
    ra += a * Math.sin(angle)
    dec += b * Math.cos(angle)
    w += c * Math.sin(angle)
  }
  return fromPoleAndMeridian(ra, dec, w % 360)
}

/** Earth uses sidereal time and precession, which stay right over millennia and include leap drift. */
export function earthOrientation(time: AstroTime): Orientation {
  const gast = SiderealTime(time) * 15 * DEG
  const rot = Rotation_EQD_EQJ(time)
  const turn = (x: number, y: number, z: number): Vec3 => {
    const v = RotateVector(rot, new Vector(x, y, z, time))
    return eqToEcl([v.x, v.y, v.z])
  }
  return { x: turn(Math.cos(gast), Math.sin(gast), 0), y: turn(-Math.sin(gast), Math.cos(gast), 0), z: turn(0, 0, 1) }
}

/** A moon that always shows its parent the same face: x toward the parent, z along the orbit normal. */
export function lockedOrientation(relative: Vec3, next: Vec3): Orientation {
  const x = norm(scale(relative, -1))
  const z = norm(cross(relative, next))
  return { x, y: cross(z, x), z }
}

export function spinOrientation(pole: Vec3, periodHours: number, jdTt: number): Orientation {
  const z = norm(pole)
  const n = norm(Math.abs(z[2]) > 0.999 ? [1, 0, 0] : cross([0, 0, 1], z))
  const m = cross(z, n)
  const turns = ((jdTt - J2000) * 24) / periodHours
  const w = (turns - Math.floor(turns)) * 2 * Math.PI
  const x = [0, 1, 2].map((i) => n[i] * Math.cos(w) + m[i] * Math.sin(w)) as Vec3
  return { x, y: cross(z, x), z }
}
