import { AU, DAY, DEG, type Vec3, cross, dot, len, scale, sub, wrapTau } from './vec.ts'

export interface OrbitSummary {
  /** Semi-major axis, metres. Negative for hyperbolic orbits. */
  a: number
  e: number
  incDeg: number
  nodeDeg: number
  periDeg: number
  trueAnomalyDeg: number
  meanAnomalyDeg: number
  periodDays: number
  /** Periapsis and apoapsis distances, metres. */
  q: number
  Q: number
  speed: number
  distance: number
}

/** Two-body elements that match a state vector at this instant. SI units, J2000 ecliptic. */
export function osculating(r: Vec3, v: Vec3, mu: number): OrbitSummary {
  const R = len(r)
  const h = cross(r, v)
  const n: Vec3 = [-h[1], h[0], 0]
  const ev = sub(scale(cross(v, h), 1 / mu), scale(r, 1 / R))
  const e = len(ev)
  const a = 1 / (2 / R - dot(v, v) / mu)
  const N = len(n)
  const node = N > 0 ? wrapTau(Math.atan2(n[1], n[0])) : 0
  const hn = scale(h, 1 / len(h))
  const angle = (from: Vec3, to: Vec3) => wrapTau(Math.atan2(dot(hn, cross(from, to)), dot(from, to)))
  const line: Vec3 = N > 0 ? n : [1, 0, 0]
  const nu = angle(ev, r)
  let M = nu
  if (e < 1) {
    const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2))
    M = wrapTau(E - e * Math.sin(E))
  }
  return {
    a, e, incDeg: Math.acos(h[2] / len(h)) / DEG, nodeDeg: node / DEG, periDeg: angle(line, ev) / DEG,
    trueAnomalyDeg: nu / DEG, meanAnomalyDeg: M / DEG,
    periodDays: a > 0 ? (2 * Math.PI * Math.sqrt(a ** 3 / mu)) / DAY : Infinity,
    q: a * (1 - e), Q: a > 0 ? a * (1 + e) : Infinity, speed: len(v), distance: R,
  }
}

/** Central-difference velocity, m/s. */
export function velocity(position: (ms: number) => Vec3, ms: number, stepMs = 60_000): Vec3 {
  return scale(sub(position(ms + stepMs), position(ms - stepMs)), 1000 / (2 * stepMs))
}

export const toAu = (metres: number) => metres / AU
