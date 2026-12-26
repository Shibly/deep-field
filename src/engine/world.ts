import type { Body } from '../data/types.ts'
import { type Orientation, earthOrientation, iauOrientation, lockedOrientation, spinOrientation } from '../ephemeris/rotation.ts'
import { relativePosition } from '../ephemeris/system.ts'
import { type SimMs, astroTime, jdTt } from '../ephemeris/time.ts'
import { DEG, type Vec3, add, eqToEcl, fromRaDec } from '../ephemeris/vec.ts'
import { type ScaleParams, drawnPosition, drawnRadius } from './scale.ts'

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

  constructor(bodies: Body[]) { for (const b of bodies) this.add(b) }

  add(body: Body): BodyState {
    const known = this.states.get(body.id)
    if (known) return known
    const parent = body.parent ? this.states.get(body.parent) : undefined
    if (body.parent && !parent) throw new Error(`${body.id} needs ${body.parent} first`)
    const s: BodyState = { body, parent, rel: [0, 0, 0], pos: [0, 0, 0], drawn: [0, 0, 0], radius: 1, orientation: IDENTITY }
    this.states.set(body.id, s)
    this.list.push(s)
    return s
  }

  remove(id: string) {
    const s = this.states.get(id)
    if (!s) return
    this.states.delete(id)
    this.list.splice(this.list.indexOf(s), 1)
  }

  get(id: string): BodyState {
    const s = this.states.get(id)
    if (!s) throw new Error(`Unknown body ${id}`)
    return s
  }

  update(ms: SimMs, scale: ScaleParams) {
    for (const s of this.list) this.place(s, ms, scale)
  }

  place(s: BodyState, ms: SimMs, scale: ScaleParams) {
    s.rel = relativePosition(s.body, ms)
    s.pos = s.parent ? add(s.parent.pos, s.rel) : s.rel
    s.radius = drawnRadius(scale, s.body.radii[0])
    s.drawn = drawnPosition(scale, s.rel, s.parent && { position: s.parent.drawn, km: s.parent.body.radii[0] })
    s.orientation = bodyOrientation(s.body, s.rel, ms)
  }
}
