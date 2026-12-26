import { AU, DAY, DEG, type Vec3, wrapPi } from './vec.ts'

/** Heliocentric gravitational parameter, m^3/s^2 (DE440). */
export const GM_SUN = 1.3271244004127942e20

export function eccentricAnomaly(M: number, e: number): number {
  M = wrapPi(M)
  let E = e < 0.8 ? M + e * Math.sin(M) : Math.PI * Math.sign(M || 1)
  for (let i = 0; i < 40; i++) {
    const s = e * Math.sin(E)
    const c = e * Math.cos(E)
    const f = E - s - M
    const d1 = 1 - c
    // Halley's step: cubic convergence, stable to e near 1.
    const step = f / (d1 - (0.5 * f * s) / d1)
    E -= step
    if (Math.abs(step) < 1e-13) break
  }
  return E
}

function hyperbolicAnomaly(M: number, e: number): number {
  let H = Math.asinh(M / e)
  for (let i = 0; i < 60; i++) {
    const step = (e * Math.sinh(H) - H - M) / (e * Math.cosh(H) - 1)
    H -= step
    if (Math.abs(step) < 1e-13) break
  }
  return H
}

/** Classical elements. Angles in degrees, distance in au, times as TDB Julian dates. */
export interface Elements {
  e: number
  /** Perihelion distance, au. Used instead of the semi-major axis so open orbits are representable. */
  q: number
  i: number
  node: number
  peri: number
  /** Time of perihelion passage. */
  tp: number
}

export interface PlanePosition { x: number; y: number }

/** Two-body position in the orbital plane, metres, x toward periapsis. */
export function planePosition(e: number, q: number, dt: number, gm = GM_SUN): PlanePosition {
  const qm = q * AU
  if (Math.abs(e - 1) < 1e-7) {
    const W = 1.5 * Math.sqrt(gm / (2 * qm ** 3)) * dt
    const y = Math.cbrt(W + Math.sqrt(W * W + 1))
    const s = y - 1 / y
    return { x: qm * (1 - s * s), y: 2 * qm * s }
  }
  const a = qm / (1 - e)
  const n = Math.sqrt(gm / Math.abs(a) ** 3)
  if (e < 1) {
    const E = eccentricAnomaly(n * dt, e)
    return { x: a * (Math.cos(E) - e), y: a * Math.sqrt(1 - e * e) * Math.sin(E) }
  }
  const H = hyperbolicAnomaly(n * dt, e)
  return { x: a * (Math.cosh(H) - e), y: -a * Math.sqrt(e * e - 1) * Math.sinh(H) }
}

/** Columns P (periapsis direction) and Q of the plane-to-ecliptic rotation. */
export function orbitBasis(i: number, node: number, peri: number): [Vec3, Vec3] {
  const [ci, si] = [Math.cos(i), Math.sin(i)]
  const [cO, sO] = [Math.cos(node), Math.sin(node)]
  const [cw, sw] = [Math.cos(peri), Math.sin(peri)]
  return [
    [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si],
    [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si],
  ]
}

export function elementsToPosition(el: Elements, jd: number): Vec3 {
  const { x, y } = planePosition(el.e, el.q, (jd - el.tp) * DAY)
  const [P, Q] = orbitBasis(el.i * DEG, el.node * DEG, el.peri * DEG)
  return [P[0] * x + Q[0] * y, P[1] * x + Q[1] * y, P[2] * x + Q[2] * y]
}

/** Elements sampled through time, each row [epoch JD, e, q, i, node, peri, tp]. */
export type ElementTable = number[][]

const rowElements = ([, e, q, i, node, peri, tp]: number[]): Elements => ({ e, q, i, node, peri, tp })

/**
 * Position from a table of osculating elements. Between two epochs the orbits that touch at each
 * one are blended, so planetary perturbations are carried by the data. Outside the table it is
 * plain two-body motion from the nearest end.
 */
export function tablePosition(table: ElementTable, jd: number): Vec3 {
  const last = table.length - 1
  if (jd <= table[0][0]) return elementsToPosition(rowElements(table[0]), jd)
  if (jd >= table[last][0]) return elementsToPosition(rowElements(table[last]), jd)
  let i = Math.min(last - 1, Math.floor(((jd - table[0][0]) / (table[last][0] - table[0][0])) * last))
  while (table[i][0] > jd) i--
  while (table[i + 1][0] < jd) i++
  const u = (jd - table[i][0]) / (table[i + 1][0] - table[i][0])
  const w = u * u * (3 - 2 * u)
  const a = elementsToPosition(rowElements(table[i]), jd)
  const b = elementsToPosition(rowElements(table[i + 1]), jd)
  return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w]
}
