import type { Body } from '../data/types.ts'
import { type Orientation, ROTATION, earthOrientation, iauOrientation, lockedOrientation, spinOrientation } from '../ephemeris/rotation.ts'
import { relativePosition } from '../ephemeris/system.ts'
import { type SimMs, astroTime, jdTt } from '../ephemeris/time.ts'
import { trackStarted } from '../ephemeris/track.ts'
import { currentOrbit } from './orbits.ts'
import { DEG, TAU, type Vec3, add, cross, dot, eqToEcl, fromRaDec, len, scale as vscale } from '../ephemeris/vec.ts'
import { type ScaleParams, drawnOffset, drawnPosition, drawnRadius } from './scale.ts'

export interface BodyState {
  body: Body
  parent?: BodyState
  /** True position relative to the parent and to the Sun, metres, J2000 ecliptic. */
  rel: Vec3
  pos: Vec3
  /** Drawn position and equatorial radius, scene units. */
  drawn: Vec3
  radius: number
  orientation: Orientation
  /** Extra factor on the drawn size of a whole system, 1 when it is the subject. */
  emphasis: number
  /** Not there yet: a spacecraft before launch. */
  hidden: boolean
  /** Set while time runs too fast to show this motion; see `strobe`. */
  held: boolean
}

/** Sidereal rotation period in ms from the IAU rate, or zero when unknown. */
export function spinPeriodMs(b: Body): number {
  if (b.spin.kind === 'earth') return 86_164_090.5
  if (b.spin.kind === 'period') return b.spin.hours * 3_600_000
  const rate = ROTATION[b.id]?.pm?.[1]
  return rate ? (360 / Math.abs(rate)) * 86_400_000 : 0
}

interface Beat { period: number; from: number | null }

/**
 * When one frame would carry a motion through more than an eighth of a turn, the eye sees a random
 * flicker. Showing whole turns only, like a stroboscope, keeps the body still while slower changes
 * such as precession stay visible. Dates and figures elsewhere always use exact time.
 */
function strobe(b: Beat, ms: number, step: number): number {
  if (!(b.period > 0) || Math.abs(step) < b.period / 8) { b.from = null; return ms }
  b.from ??= ms
  return ms - ((ms - b.from) % b.period)
}

/** Sidereal period in ms, measured from the motion itself over ever longer spans. */
export function orbitPeriod(b: Body, ms: SimMs, guessMs: number): number {
  let P = guessMs
  if (!Number.isFinite(P) || P <= 0) return 0
  for (const k of [1, 8, 64]) {
    if (k > 1 && k * P > 500 * 365.25 * 86_400_000) break
    const a = relativePosition(b, ms), c = relativePosition(b, ms + k * P)
    const n = cross(a, relativePosition(b, ms + P / 50))
    const turn = Math.atan2(dot(cross(a, c), n) / len(n), dot(a, c))
    P /= 1 + turn / (TAU * k)
  }
  return P
}

const IDENTITY: Orientation = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }

export function bodyOrientation(b: Body, rel: Vec3, ms: SimMs): Orientation {
  switch (b.spin.kind) {
    case 'earth': return earthOrientation(astroTime(ms))
    case 'iau': return iauOrientation(b.id, jdTt(ms)) ?? IDENTITY
    case 'locked': return lockedOrientation(rel, relativePosition(b, ms + 60_000))
    case 'period': return spinOrientation(b.spin.pole ? eqToEcl(fromRaDec(b.spin.pole[0] * DEG, b.spin.pole[1] * DEG)) : [0, 0, 1], b.spin.hours, jdTt(ms))
  }
}

/** Every active body's true and drawn state at one instant. No rendering, so tests can use it directly. */
export class World {
  readonly states = new Map<string, BodyState>()
  readonly list: BodyState[] = []
  private readonly beats = new Map<string, { orbit: Beat; spin: Beat }>()

  constructor(bodies: Body[]) { for (const b of bodies) this.add(b) }

  add(body: Body): BodyState {
    const known = this.states.get(body.id)
    if (known) return known
    const parent = body.parent ? this.states.get(body.parent) : undefined
    if (body.parent && !parent) throw new Error(`${body.id} needs ${body.parent} first`)
    const s: BodyState = { body, parent, rel: [0, 0, 0], pos: [0, 0, 0], drawn: [0, 0, 0], radius: 1, orientation: IDENTITY, hidden: false, held: false, emphasis: 1 }
    this.states.set(body.id, s)
    this.list.push(s)
    return s
  }

  remove(id: string) {
    const s = this.states.get(id)
    if (!s) return
    this.states.delete(id)
    this.beats.delete(id)
    this.list.splice(this.list.indexOf(s), 1)
  }

  get(id: string): BodyState {
    const s = this.states.get(id)
    if (!s) throw new Error(`Unknown body ${id}`)
    return s
  }

  /** `step` is the simulated time since the last frame; zero always gives exact positions. */
  update(ms: SimMs, scale: ScaleParams, step = 0) {
    for (const s of this.list) this.place(s, ms, scale, step)
  }

  private beat(s: BodyState, ms: SimMs) {
    let b = this.beats.get(s.body.id)
    if (!b) {
      const m = s.body.motion.kind
      const guess = m === 'origin' || m === 'track' ? 0 : (currentOrbit(s, ms)?.periodDays ?? 0) * 86_400_000
      const spin = s.body.spin.kind === 'period' ? s.body.spin.hours * 3_600_000 : s.body.spin.kind === 'locked' ? 0 : spinPeriodMs(s.body)
      b = { orbit: { period: guess > 0 && guess < 400 * 365 * 86_400_000 ? orbitPeriod(s.body, ms, guess) : 0, from: null }, spin: { period: spin, from: null } }
      this.beats.set(s.body.id, b)
    }
    return b
  }

  place(s: BodyState, ms: SimMs, scale: ScaleParams, step = 0) {
    let at = ms, turn = ms
    if (step !== 0) {
      const b = this.beat(s, ms)
      at = strobe(b.orbit, ms, step)
      turn = s.body.spin.kind === 'locked' ? at : strobe(b.spin, ms, step)
    }
    s.held = at !== ms || turn !== ms
    if (s.body.motion.kind === 'track') s.hidden = !trackStarted(s.body.motion.rows, jdTt(ms))
    s.rel = relativePosition(s.body, at)
    s.pos = s.parent ? add(s.parent.pos, s.rel) : s.rel
    const k = (s.parent ?? s).emphasis
    s.radius = drawnRadius(scale, s.body.radii[0]) * k
    s.drawn = s.parent ? add(s.parent.drawn, vscale(drawnOffset(scale, s.rel, s.parent.body.radii[0]), k)) : drawnPosition(scale, s.rel)
    s.orientation = bodyOrientation(s.body, s.rel, turn)
  }
}
