import type { Vec3 } from './vec.ts'

/** Spacecraft path as [Julian date, x, y, z (km), vx, vy, vz (km/s)], joined by cubic curves that match both. */
export function trackPosition(rows: number[][], jd: number): Vec3 {
  const last = rows.length - 1
  if (jd <= rows[0][0]) return [rows[0][1], rows[0][2], rows[0][3]]
  if (jd >= rows[last][0]) {
    const r = rows[last], dt = (jd - r[0]) * 86_400
    return [r[1] + r[4] * dt, r[2] + r[5] * dt, r[3] + r[6] * dt]
  }
  let lo = 0, hi = last
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rows[mid][0] <= jd) lo = mid; else hi = mid }
  const a = rows[lo], b = rows[hi], T = (b[0] - a[0]) * 86_400, u = ((jd - a[0]) * 86_400) / T
  const u2 = u * u, u3 = u2 * u
  const h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2
  return [1, 2, 3].map((c) => h0 * a[c] + h1 * T * a[c + 3] + h2 * b[c] + h3 * T * b[c + 3]) as Vec3
}
export const trackStarted = (rows: number[][], jd: number) => jd >= rows[0][0]
