import { J2000, type Vec3, cross, norm } from './vec.ts'
import { eccentricAnomaly } from './kepler.ts'

/** amplitude * cos(phase + rate * t), or the matching rotating complex vector. */
export type Term = [amplitude: number, phase: number, rate: number]

/**
 * A perturbed ellipse in a reference plane.
 *
 * Mean longitude = l[0] + l[1] t + l[2] t^2 + sum(lon cosine terms).
 * The eccentricity vector (k + ih) and the pole tilt (q + ip) are each a constant plus rotating
 * terms, which is how precession, forced eccentricity and resonances show up physically.
 * Units: km, radians, days from J2000 (TDB). `pole` is in the J2000 ecliptic frame.
 */
export interface SatelliteOrbit {
  pole: Vec3
  a: number
  l: [number, number, number]
  lon: Term[]
  ecc0: [number, number]
  ecc: Term[]
  inc0: [number, number]
  inc: Term[]
}

/** Deterministic in-plane axes for a pole. x lies on the ecliptic. */
export function poleBasis(pole: Vec3): [Vec3, Vec3, Vec3] {
  const z = norm(pole)
  const x = norm(Math.hypot(z[0], z[1]) < 1e-9 ? [1, 0, 0] : [-z[1], z[0], 0])
  return [x, cross(z, x), z]
}

function rotating(constant: [number, number], terms: Term[], t: number): [number, number] {
  let [x, y] = constant
  for (const [amp, phase, rate] of terms) {
    x += amp * Math.cos(phase + rate * t)
    y += amp * Math.sin(phase + rate * t)
  }
  return [x, y]
}

export interface SatelliteElements { a: number; lambda: number; k: number; h: number; q: number; p: number }

export function satelliteElements(o: SatelliteOrbit, jd: number): SatelliteElements {
  const t = jd - J2000
  let lambda = o.l[0] + o.l[1] * t + o.l[2] * t * t
  for (const [amp, phase, rate] of o.lon) lambda += amp * Math.cos(phase + rate * t)
  const [k, h] = rotating(o.ecc0, o.ecc, t)
  const [q, p] = rotating(o.inc0, o.inc, t)
  return { a: o.a, lambda, k, h, q, p }
}

/** Position at eccentric anomaly E, in reference-plane coordinates. w is the longitude of periapsis. */
function fromElements({ a, q, p }: SatelliteElements, E: number, w: number, e: number): Vec3 {
  const b = Math.sqrt(1 - e * e)
  const xo = a * (Math.cos(E) - e)
  const yo = a * b * Math.sin(E)
  // In-plane axes measured from the reference x axis, so nothing is singular at zero inclination.
  const X = xo * Math.cos(w) - yo * Math.sin(w)
  const Y = xo * Math.sin(w) + yo * Math.cos(w)
  // q + ip = sin(i/2) exp(i node)
  const c2 = Math.sqrt(Math.max(0, 1 - q * q - p * p))
  return [
    X * (1 - 2 * p * p) + Y * 2 * p * q,
    X * 2 * p * q + Y * (1 - 2 * q * q),
    2 * c2 * (Y * q - X * p),
  ]
}

function toWorld(o: SatelliteOrbit, v: Vec3): Vec3 {
  const [x, y, z] = poleBasis(o.pole)
  return [
    x[0] * v[0] + y[0] * v[1] + z[0] * v[2],
    x[1] * v[0] + y[1] * v[1] + z[1] * v[2],
    x[2] * v[0] + y[2] * v[1] + z[2] * v[2],
  ]
}

/** Position relative to the parent, km, J2000 ecliptic. */
export function satellitePosition(o: SatelliteOrbit, jd: number): Vec3 {
  const el = satelliteElements(o, jd)
  const e = Math.min(0.99, Math.hypot(el.k, el.h))
  const w = e > 0 ? Math.atan2(el.h, el.k) : 0
  return toWorld(o, fromElements(el, eccentricAnomaly(el.lambda - w, e), w, e))
}

/** Points around the instantaneous ellipse, for drawing the orbit through the moon's position. */
export function satelliteOrbitPoints(o: SatelliteOrbit, jd: number, count: number): Vec3[] {
  const el = satelliteElements(o, jd)
  const e = Math.min(0.99, Math.hypot(el.k, el.h))
  const w = e > 0 ? Math.atan2(el.h, el.k) : 0
  return Array.from({ length: count }, (_, i) => toWorld(o, fromElements(el, (i / count) * 2 * Math.PI, w, e)))
}
