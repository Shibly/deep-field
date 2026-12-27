import type { DeepSky } from '../data/skydata.ts'
import { type Vec3, dot, len, scale, sub } from '../ephemeris/vec.ts'
import type { GlowField } from './glow.ts'
import type { Card } from './photoLayer.ts'

/** Smallest radius, in CSS pixels, at which the first, the next and all later objects are shown. */
const SIZES: [rank: number, px: number][] = [[14, 27], [70, 21], [Infinity, 16]]
/** How well known an object is: bright, on Messier's list, with a name of its own. */
const fame = (d: DeepSky) => -(d.mag ?? 10) + (d.messier ? 2.2 : 0) + (d.name ? 2 : 0) + (d.kind === 'galaxy' ? 2.4 : d.kind === 'open' ? -2.5 : 0)

export interface Stage {
  /** Viewer in parsecs from the Sun, or null where distances do not matter. */
  eye: Vec3 | null
  /** Device pixels per radian, and per CSS pixel. */
  ppr: number; ratio: number
  /** Share of the usual size, and the most objects over the whole sky. */
  size: number; most: number
  now: number; dt: number
}

/**
 * At true scale nearly every nebula and galaxy is a speck until the view closes in. This picks the best known ones
 * that fit without covering each other and gives them a least size on screen. Places stay exact, and an object
 * larger than its least size is always drawn true.
 */
export class Showcase {
  private readonly cards: Card[]
  private readonly glow: GlowField
  private readonly goal: Float32Array
  /** Least radius now, CSS pixels. */
  private readonly now: Float32Array
  private readonly index = new Map<string, number>()
  private last = { at: -Infinity, ppr: 0, eye: null as Vec3 | null, on: false }
  private moving = false
  private ratio = 1

  constructor(cards: Card[], glow: GlowField) {
    this.cards = [...cards].sort((a, b) => fame(b.d) - fame(a.d)); this.glow = glow
    this.goal = new Float32Array(cards.length); this.now = new Float32Array(cards.length)
    this.cards.forEach((c, i) => this.index.set(c.d.code, i))
  }

  /** Least radius of an object in CSS pixels, 0 when it is drawn true. */
  least(code: string): number { const i = this.index.get(code); return i === undefined ? 0 : this.now[i] }
  /** The same in device pixels. */
  readonly leastDevice = (code: string) => this.least(code) * this.ratio
  /** Objects drawn larger than life now, best known first. */
  shown(): DeepSky[] { return this.list }
  private list: DeepSky[] = []
  /** True while sizes are still changing. */
  get busy() { return this.moving }

  update(v: Stage, on: boolean) {
    const { last } = this
    this.ratio = v.ratio
    const moved = v.eye && last.eye ? len(sub(v.eye, last.eye)) > 0.03 * Math.max(5, len(v.eye)) : v.eye !== last.eye
    if (on !== last.on || (v.now - last.at > 140 && (moved || Math.abs(Math.log(v.ppr / (last.ppr || 1))) > 0.03))) {
      this.last = { at: v.now, ppr: v.ppr, eye: v.eye, on }
      this.pick(v, on)
      this.list = this.cards.filter((_, i) => this.goal[i] > 0).map((c) => c.d)
      this.moving = true
    }
    if (!this.moving) return
    const k = 1 - Math.exp(-7 * v.dt)
    let busy = false
    for (let i = 0; i < this.now.length; i++) {
      const gap = this.goal[i] - this.now[i]
      if (gap === 0) continue
      this.now[i] = Math.abs(gap) < 0.05 ? this.goal[i] : this.now[i] + gap * k
      busy = true
      this.glow.least(this.cards[i].d.code, this.now[i])
    }
    this.moving = busy
    if (busy) this.glow.flush()
  }

  private pick(v: Stage, on: boolean) {
    this.goal.fill(0)
    if (!on) return
    const css = v.ppr / v.ratio, dirs: Vec3[] = [], radii: number[] = []
    let rank = 0
    for (let i = 0; i < this.cards.length && rank < v.most; i++) {
      const c = this.cards[i], d = c.d
      let dir = c.mid, wide = c.reach
      if (v.eye) {
        if (!d.distPc) continue
        const rel = sub(scale(c.mid, d.distPc), v.eye), gap = Math.max(len(rel), 1e-9)
        // From outside the galaxy its nebulae and clusters are part of the disc.
        if (d.kind !== 'galaxy' && d.kind !== 'group' && gap > 9000) continue
        dir = scale(rel, 1 / gap); wide = (c.reach * d.distPc) / gap
      }
      const px = SIZES.find(([to]) => rank < to)![1] * v.size, r = Math.max(px, wide * css)
      let fits = true
      for (let j = 0; j < dirs.length; j++) {
        const near = ((r + radii[j]) * 1.02) / css
        // Compared by cosine, which is quick; the small-angle form keeps precision.
        if (dot(dir, dirs[j]) > 1 - (near * near) / 2) { fits = false; break }
      }
      if (!fits) continue
      dirs.push(dir); radii.push(r); rank++
      if (px > wide * css) this.goal[i] = px
    }
  }
}
