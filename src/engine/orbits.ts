import { ROTATION } from '../ephemeris/rotation.ts'
import { relativePosition } from '../ephemeris/system.ts'
import { GM_SUN } from '../ephemeris/kepler.ts'
import { type OrbitSummary, osculating } from '../ephemeris/osculating.ts'
import { DAY, DEG, type Vec3, cross, dot, len, scale, sub } from '../ephemeris/vec.ts'
import type { LineBatch } from './lines.ts'
import { type ScaleParams, drawnOffset } from './scale.ts'
import type { BodyState } from './world.ts'

const N = 300
/** Offsets in eccentric anomaly, trailing the body and packed tightly beside it. */
const STEP = Array.from({ length: N + 1 }, (_, j) => {
  const u = (2 * j) / N - 1
  return -Math.PI * (1 + Math.sign(u) * (1 - (1 - Math.abs(u)) ** 1.7))
})
const COS = STEP.map(Math.cos), SIN = STEP.map(Math.sin)
/** Bright just behind the body and faint just ahead of it, which shows the direction of travel. */
const FADE = STEP.map((d) => 1 - 0.86 * (-d / (2 * Math.PI)) ** 0.6)

export const parentGm = (s: BodyState) => (s.parent ? ((ROTATION[s.parent.body.id]?.gm ?? s.parent.body.gm ?? 0) + (s.body.gm ?? 0)) * 1e9 : GM_SUN + (s.body.gm ?? 0) * 1e9)

export interface Orbit extends OrbitSummary {
  /** Unit vectors toward periapsis and a quarter turn ahead of it. */
  toPeri: Vec3
  ahead: Vec3
}

export function currentOrbit(s: BodyState, ms: number): Orbit | null {
  const mu = parentGm(s)
  if (mu <= 0) return null
  const r = relativePosition(s.body, ms)
  // A step short enough to be local, long enough to survive double-precision differencing.
  const step = Math.min(3_600_000, Math.max(20_000, Math.sqrt(len(r) ** 3 / mu) * 2))
  const v = scale(sub(relativePosition(s.body, ms + step), relativePosition(s.body, ms - step)), 1000 / (2 * step))
  const o = osculating(r, v, mu)
  const h = cross(r, v)
  const [cO, sO, ci, si, cw, sw] = [Math.cos(o.nodeDeg * DEG), Math.sin(o.nodeDeg * DEG), Math.cos(o.incDeg * DEG), Math.sin(o.incDeg * DEG), Math.cos(o.periDeg * DEG), Math.sin(o.periDeg * DEG)]
  const P: Vec3 = [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si]
  return { ...o, toPeri: P, ahead: scale(cross(h, P), 1 / len(h)) }
}

/** Point on the orbit at a true anomaly, metres from the parent. */
export function orbitPoint(o: Orbit, nu: number): Vec3 {
  const r = (o.q * (1 + o.e)) / (1 + o.e * Math.cos(nu))
  return [0, 1, 2].map((i) => r * (Math.cos(nu) * o.toPeri[i] + Math.sin(nu) * o.ahead[i])) as Vec3
}

export class OrbitPath {
  orbit: Orbit | null = null
  private at = Number.NaN
  readonly state: BodyState

  constructor(state: BodyState) { this.state = state }

  refresh(ms: number) {
    const period = this.orbit?.periodDays ?? 0
    const slack = Number.isFinite(period) ? Math.min((period * DAY * 1000) / 400, 5 * 86_400_000) : 5 * 86_400_000
    if (Math.abs(ms - this.at) < slack) return
    this.orbit = currentOrbit(this.state, ms)
    this.at = ms
  }

  /** Writes the path relative to the camera. Vertex zero is the body itself. */
  draw(batch: LineBatch, scaleParams: ScaleParams, camera: Vec3, rgb: [number, number, number], alpha: number, width: number, stride: number) {
    const o = this.orbit
    if (!o) return
    const { toPeri: P, ahead: Q } = o
    const s = this.state
    const parentKm = s.parent?.body.radii[0], k = s.parent?.emphasis ?? 1
    const [ox, oy, oz] = s.parent ? sub(s.parent.drawn, camera) : scale(camera, -1)
    let px = 0, py = 0, pz = 0, pa = 0, have = false
    const put = (r: Vec3, fade: number) => {
      const d = drawnOffset(scaleParams, r, parentKm)
      d[0] *= k; d[1] *= k; d[2] *= k
      // Ecliptic to three.js axes.
      const x = ox + d[0], y = oz + d[2], z = -(oy + d[1])
      const a = alpha * fade
      if (have) batch.add(px, py, pz, pa, x, y, z, a, rgb[0], rgb[1], rgb[2], width)
      px = x; py = y; pz = z; pa = a; have = true
    }
    if (o.e < 0.999 && o.a > 0) {
      const b = o.a * Math.sqrt(1 - o.e * o.e)
      const c0 = dot(s.rel, P) / o.a + o.e, s0 = dot(s.rel, Q) / b
      const n = Math.hypot(c0, s0) || 1
      const cE = c0 / n, sE = s0 / n
      put(s.rel, FADE[0])
      for (let j = stride; j < N; j += stride) {
        const c = cE * COS[j] - sE * SIN[j], q = sE * COS[j] + cE * SIN[j]
        const x = o.a * (c - o.e), y = b * q
        put([x * P[0] + y * Q[0], x * P[1] + y * Q[1], x * P[2] + y * Q[2]], FADE[j])
      }
      put(s.rel, FADE[N])
    } else {
      // Open orbits: a long arc around the Sun out to a fixed distance.
      const far = Math.max(o.distance * 1.4, o.q * 30)
      const limit = Math.acos(Math.max(-1, Math.min(1, ((o.q * (1 + o.e)) / far - 1) / o.e)))
      for (let j = 0; j <= N; j += stride) put(orbitPoint(o, limit * (1 - (2 * j) / N)), 0.5)
    }
  }
}
