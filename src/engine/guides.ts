import { ROTATION } from '../ephemeris/rotation.ts'
import { heliocentricPosition } from '../ephemeris/system.ts'
import { AU, TAU, type Vec3, add, dot, len, norm, scale, sub } from '../ephemeris/vec.ts'
import type { SkyEvent } from '../ephemeris/events.ts'
import type { Settings } from '../state/store.ts'
import { distance, km } from '../ui/format.ts'
import type { LineBatch } from './lines.ts'
import { currentOrbit, orbitPoint } from './orbits.ts'
import type { Mark } from './overlay.ts'
import { type ScaleParams, drawnDistance, drawnOffset } from './scale.ts'
import { type BodyState, type World, bodyOrientation } from './world.ts'

type Rgb = [number, number, number]
const CHALK: Rgb = [0.83, 0.82, 0.78], ICE: Rgb = [0.33, 0.57, 0.7], SODIUM: Rgb = [0.87, 0.45, 0.1]

export interface GuideContext {
  world: World
  scale: ScaleParams
  camera: Vec3
  ratio: number
  settings: Settings
  /** Body the camera orbits, and the one whose panel is open. */
  target: BodyState
  selected: BodyState | null
  measure: { a: string; b: string | null } | null
  event: SkyEvent | null
  ms: number
  /** Screen position of a drawn point, or null when behind the camera. */
  project: (rel: Vec3) => { x: number; y: number } | null
  radiusOnScreen: (id: string) => number
}

/** Spin seen from above the IAU north pole: 1 counter-clockwise, -1 clockwise. */
const spinSign = (s: BodyState) => (s.body.spin.kind === 'iau' && (ROTATION[s.body.id]?.pm?.[1] ?? 1) < 0 ? -1 : 1)

/** Reference planes, axes, orbit geometry and measuring lines. Everything here explains the scene and can be switched off. */
export class Guides {
  marks: Mark[] = []
  private path: { id: string; points: (Vec3 | null)[] } | null = null
  private c!: GuideContext
  private batch!: LineBatch

  draw(batch: LineBatch, c: GuideContext) {
    this.batch = batch; this.c = c; this.marks = []
    const o = c.settings
    if (o.ecliptic) this.ecliptic()
    if (o.equator) this.equator(c.target)
    if (o.axes || c.event?.kind === 'season') for (const s of c.world.list) if ((o.axes || s.body.id === 'earth') && !s.body.minor && s.body.kind !== 'probe' && s.body.id !== 'saturn-rings' && c.radiusOnScreen(s.body.id) > 7) this.axis(s)
    if (o.orbitDetails && c.selected) this.orbit(c.selected)
    if (c.event?.kind === 'solar-eclipse') this.track(c.event)
    if (c.event && !/eclipse|season/.test(c.event.kind)) this.sight(c.event)
    if (c.measure?.b) this.measure(c.measure.a, c.measure.b)
  }

  private line(a: Vec3, b: Vec3, alphaA: number, alphaB: number, rgb: Rgb, width = 0.4) {
    const [p, q] = [sub(a, this.c.camera), sub(b, this.c.camera)]
    this.batch.add(p[0], p[2], -p[1], alphaA, q[0], q[2], -q[1], alphaB, rgb[0], rgb[1], rgb[2], width * this.c.ratio)
  }

  private label(id: string, text: string, at: Vec3, sub2?: string, color = '#d6d3cb', dot = false) {
    const p = this.c.project(sub(at, this.c.camera))
    if (p) this.marks.push({ id: `guide:${id}`, text, x: p.x, y: p.y, r: 0, color, alpha: 0.85, selected: false, dot, priority: 5e8, size: 12, sub: sub2, passive: true })
  }

  private circle(center: Vec3, u: Vec3, w: Vec3, r: number, alpha: number, rgb: Rgb, n = 96, width = 0.35) {
    let last = add(center, scale(u, r))
    for (let i = 1; i <= n; i++) {
      const a = (i / n) * TAU
      const next = add(center, add(scale(u, r * Math.cos(a)), scale(w, r * Math.sin(a))))
      this.line(last, next, alpha, alpha, rgb, width)
      last = next
    }
  }

  private ecliptic() {
    const { scale: p } = this.c
    const rings = [1, 2, 5, 10, 20, 30, 40]
    const view = Math.atan2(this.c.camera[1], this.c.camera[0]) - 0.35
    for (const au of rings) {
      const r = drawnDistance(p, au * AU)
      this.circle([0, 0, 0], [1, 0, 0], [0, 1, 0], r, 0.2, ICE, 160)
      this.label(`au-${au}`, `${au} au`, [r * Math.cos(view), r * Math.sin(view), 0], undefined, '#9cc7da')
    }
    const inner = drawnDistance(p, AU), outer = drawnDistance(p, 40 * AU)
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, d: Vec3 = [Math.cos(a), Math.sin(a), 0]; this.line(scale(d, inner), scale(d, outer), 0.13, 0.05, ICE, 0.3) }
    // The direction of the March equinox, where ecliptic longitude is counted from.
    this.label('equinox', '0° longitude', [outer * 1.03, 0, 0], undefined, '#9cc7da')
  }

  private equator(s: BodyState) {
    const { x, y } = s.orientation, R = s.radius
    for (const k of [1.25, 1.75, 2.5]) this.circle(s.drawn, x, y, R * k, 0.42, ICE)
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, d = add(scale(x, Math.cos(a)), scale(y, Math.sin(a))); this.line(add(s.drawn, scale(d, R * 1.25)), add(s.drawn, scale(d, R * 2.5)), 0.3, 0.08, ICE, 0.3) }
  }

  private axis(s: BodyState) {
    const { x, y, z } = s.orientation
    const polar = s.radius * (s.body.radii[2] / s.body.radii[0])
    const top = add(s.drawn, scale(z, polar * 1.55)), bottom = add(s.drawn, scale(z, -polar * 1.35))
    this.line(bottom, top, 0.35, 0.95, CHALK, 0.55)
    // An open circle around the north end, with an arrowhead in the direction of spin.
    const c = add(s.drawn, scale(z, polar * 1.4)), r = s.radius * 0.17, sign = spinSign(s)
    const p = (a: number, k = 1): Vec3 => add(c, add(scale(x, r * k * Math.cos(a)), scale(y, r * k * Math.sin(a) * sign)))
    for (let i = 0; i < 22; i++) this.line(p((i / 24) * TAU), p(((i + 1) / 24) * TAU), 0.9, 0.9, SODIUM, 0.5)
    const tip = p((22 / 24) * TAU)
    this.line(tip, p((19.6 / 24) * TAU, 1.3), 0.9, 0.9, SODIUM, 0.5); this.line(tip, p((19.6 / 24) * TAU, 0.7), 0.9, 0.9, SODIUM, 0.5)
    if (this.c.radiusOnScreen(s.body.id) > 40) this.label(`north-${s.body.id}`, 'N', add(s.drawn, scale(z, polar * 1.68)))
  }

  /** Nearest and farthest points, the line where the orbit crosses Earth’s orbital plane, and how far it leans from it. */
  private orbit(s: BodyState) {
    const o = currentOrbit(s, this.c.ms)
    if (!o || s.body.kind === 'probe') return
    const parentKm = s.parent?.body.radii[0], k = s.parent?.emphasis ?? 1
    const base: Vec3 = s.parent?.drawn ?? [0, 0, 0]
    const place = (r: Vec3): Vec3 => add(base, scale(drawnOffset(this.c.scale, r, parentKm), k))
    const text = (r: Vec3) => (s.parent ? km(len(r)) : distance(len(r)))
    const around = s.parent?.body.name ?? 'Sun'
    const peri = orbitPoint(o, 0)
    this.label('peri', s.parent ? `Closest to ${around}` : 'Perihelion', place(peri), text(peri), '#f0b35b', true)
    if (o.e < 0.999) {
      const apo = orbitPoint(o, Math.PI)
      this.label('apo', s.parent ? `Farthest from ${around}` : 'Aphelion', place(apo), text(apo), '#f0b35b', true)
      this.line(place(peri), base, 0.75, 0.3, SODIUM); this.line(base, place(apo), 0.3, 0.75, SODIUM)
    }
    if (s.parent) return
    const w = (-o.periDeg * Math.PI) / 180
    const reachable = (nu: number) => o.e < 0.999 || 1 + o.e * Math.cos(nu) > 0.05
    for (const [name, nu, id] of [['Ascending node', w, 'asc'], ['Descending node', w + Math.PI, 'desc']] as const) {
      if (o.incDeg < 0.1 || !reachable(nu)) continue
      const at = place(orbitPoint(o, nu))
      this.label(id, name, at, undefined, '#9cc7da', true)
      this.line(base, at, 0.25, 0.7, ICE)
    }
    if (o.incDeg < 0.1 || o.e >= 0.999) return
    for (let i = 0; i < 72; i++) {
      const at = place(orbitPoint(o, (i / 72) * TAU))
      this.line(at, [at[0], at[1], 0], 0.36, 0.05, ICE, 0.3)
    }
  }

  /** Point of the ground under the middle of the Moon's shadow at a date, as a direction fixed to the turning Earth. */
  private shadowAt(ms: number): Vec3 | null {
    const earth = this.c.world.get('earth'), find = (id: string) => this.c.world.states.get(id)?.body
    const e = heliocentricPosition(earth.body, ms, find), m = sub(heliocentricPosition(this.c.world.get('moon').body, ms, find), e)
    const sun = norm(scale(e, -1)), along = dot(m, sun), off = sub(m, scale(sun, along))
    const R = earth.body.radii[0] * 1000, h = R * R - dot(off, off)
    if (h < 0 || along < 0) return null
    const p = norm(add(off, scale(sun, Math.sqrt(h)))), o = bodyOrientation(earth.body, earth.rel, ms)
    return [dot(p, o.x), dot(p, o.y), dot(p, o.z)]
  }

  /** The line the shadow's centre draws across the ground, and where it is now. */
  private track(e: SkyEvent) {
    const s = this.c.world.get('earth')
    if (this.c.radiusOnScreen('earth') < 30) return
    if (this.path?.id !== e.id) this.path = { id: e.id, points: Array.from({ length: 181 }, (_, i) => this.shadowAt(e.ms + (i - 90) * 120_000)) }
    const place = (v: Vec3) => add(s.drawn, scale(add(add(scale(s.orientation.x, v[0]), scale(s.orientation.y, v[1])), scale(s.orientation.z, v[2])), s.radius * 1.004))
    const p = this.path.points
    for (let i = 1; i < p.length; i++) if (p[i - 1] && p[i]) this.line(place(p[i - 1]!), place(p[i]!), 0.85, 0.85, SODIUM, 0.5)
    const now = this.shadowAt(this.c.ms)
    if (now) { const at = place(now); if (dot(sub(at, s.drawn), sub(this.c.camera, at)) > 0) this.label('shadow', 'Middle of the shadow', at, undefined, '#f0b35b', true) }
  }

  /** Lines of sight from Earth through the bodies of an event. */
  private sight(e: SkyEvent) {
    const earth = this.c.world.get('earth').drawn
    for (const id of e.bodies) {
      const s = this.c.world.states.get(id)
      if (!s) continue
      this.line(earth, s.drawn, 0.9, 0.9, SODIUM, 0.55)
    }
  }

  private measure(a: string, b: string) {
    const A = this.c.world.states.get(a), B = this.c.world.states.get(b)
    if (!A || !B) return
    this.line(A.drawn, B.drawn, 1, 1, SODIUM, 0.7)
    const find = (id: string) => this.c.world.states.get(id)?.body
    const d = len(sub(heliocentricPosition(A.body, this.c.ms, find), heliocentricPosition(B.body, this.c.ms, find)))
    // The middle of the visible gap between the two discs.
    const dir = norm(sub(B.drawn, A.drawn)), gap = len(sub(B.drawn, A.drawn))
    this.label('measure', distance(d), add(A.drawn, scale(dir, (A.radius + gap - B.radius) / 2)), undefined, '#f0b35b')
  }
}
