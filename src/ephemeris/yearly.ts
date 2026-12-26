import { type Vec3, DEG } from './vec.ts'
import { orbitBasis } from './kepler.ts'

/**
 * Moons without a fitted orbit: osculating elements from JPL Horizons once a year, interpolated.
 * Rows are [Julian date, mean longitude (unwrapped, degrees), semi-major axis (km), k, h, q, p] in the J2000
 * ecliptic. Retrograde orbits use the mirrored set, which stays smooth near 180 degrees of tilt.
 */
export type YearlyRows = { retro: boolean; rows: number[][] }

/** Equinoctial elements from classical ones (degrees). */
export function toEquinoctial(e: number, iDeg: number, nodeDeg: number, periDeg: number, meanDeg: number, retro: boolean): [lambda: number, k: number, h: number, q: number, p: number] {
  const s = retro ? -1 : 1
  const long = periDeg + s * nodeDeg
  const t = Math.tan((iDeg * DEG) / 2) ** s
  return [meanDeg + long, e * Math.cos(long * DEG), e * Math.sin(long * DEG), t * Math.cos(nodeDeg * DEG), t * Math.sin(nodeDeg * DEG)]
}

export function yearlyElements(y: YearlyRows, jd: number) {
  const { rows } = y
  const last = rows.length - 1
  let i = Math.floor((jd - rows[0][0]) / ((rows[last][0] - rows[0][0]) / last))
  i = Math.max(0, Math.min(last - 1, i))
  while (i > 0 && rows[i][0] > jd) i--
  while (i < last - 1 && rows[i + 1][0] < jd) i++
  const a = rows[i], b = rows[i + 1]
  const u = (jd - a[0]) / (b[0] - a[0])
  const v = (c: number) => a[c] + (b[c] - a[c]) * u
  // Past either end the mean motion carries on and the shape holds still.
  const w = (c: number) => (u < 0 ? a[c] : u > 1 ? b[c] : v(c))
  return { lambda: v(1), a: w(2), k: w(3), h: w(4), q: w(5), p: w(6) }
}

/** Kilometres from the planet, J2000 ecliptic. */
export function yearlyPosition(y: YearlyRows, jd: number): Vec3 {
  const { lambda, a, k, h, q, p } = yearlyElements(y, jd)
  const s = y.retro ? -1 : 1
  const e = Math.min(0.95, Math.hypot(k, h)), long = Math.atan2(h, k), node = Math.atan2(p, q), t = Math.hypot(p, q)
  const inc = 2 * Math.atan(y.retro ? 1 / Math.max(t, 1e-9) : t)
  const M = ((lambda % 360) * DEG) - long
  let E = M + e * Math.sin(M)
  for (let j = 0; j < 12; j++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-10) break }
  const x = a * (Math.cos(E) - e), z = a * Math.sqrt(1 - e * e) * Math.sin(E)
  const [P, Q] = orbitBasis(inc, node, long - s * node)
  return [P[0] * x + Q[0] * z, P[1] * x + Q[1] * z, P[2] * x + Q[2] * z]
}
