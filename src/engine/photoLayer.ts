import { AdditiveBlending, BackSide, BoxGeometry, type BufferGeometry, DoubleSide, Matrix4, Mesh, NodeMaterial, PlaneGeometry, type Texture, Vector3 } from 'three/webgpu'
import type { DeepSky } from '../data/skydata.ts'
import { skyDirection } from '../data/skydata.ts'
import { type Photo, photoOf, photoSize, photoSlug } from '../data/photos.ts'
import { DEG, type Vec3, add, cross, dot, len, norm, scale, sub } from '../ephemeris/vec.ts'
import { toThree } from './frame.ts'
import { peak } from './output.ts'
import { type N, lattice, t } from './shading.ts'
import type { TextureStore } from './textures.ts'

/** How a photograph gains depth: a tilted disc of stars, a cloud, or something round that looks alike from every side. */
export type Shape = 'disc' | 'cloud' | 'ball'
/** Everything about a photographed object that does not change, in units of its own distance from the Sun. */
export interface Card {
  d: DeepSky; photo: Photo; shape: Shape
  /** Middle of the picture, and from there to its right and top edges, for an object one unit away. */
  mid: Vec3; u: Vec3; v: Vec3
  /** Line of sight from Earth. */
  out: Vec3
  /** Half the object's own size, and half the picture's diagonal. */
  radius: number; reach: number
  /** Depth gained per unit moved along `u` and `v`, for a tilted disc. */
  lean: [number, number]; q: number; early: boolean
}

/** Galaxies seen nearly edge on would stretch without end if their tilt were taken at its word. */
const STEEPEST = 3
/** Pictures of several galaxies, or of ones too torn to be a disc. */
const LOOSE = new Set(['NGC 4676', 'NGC 4038', 'NGC 4435', 'NGC 3166', 'NGC 4649', 'NGC 4194', 'IC 2431 NED02', 'HCG079', 'HCG092', 'NGC 3034', 'NGC 1275', 'NGC 292', 'ESO056-115', 'NGC 6822', 'IC 1613'])

export function cardOf(d: DeepSky): Card | null {
  const photo = photoOf(d.code)
  if (!photo || photo.inside) return null
  const mid = skyDirection(...photo.at), pole = skyDirection(0, 90)
  const east = Math.abs(photo.at[1]) > 89.9 ? skyDirection(photo.at[0] + 90, 0) : norm(cross(pole, mid)), north = cross(mid, east)
  const flat = ([e, n]: [number, number]) => add(scale(east, e * DEG), scale(north, n * DEG))
  const u = flat(photo.u), v = flat(photo.v), pa = d.pa * DEG
  const early = d.kind === 'galaxy' && /^(E|cD)/.test(d.hubble ?? '')
  const shape: Shape = d.kind === 'galaxy' ? (early || LOOSE.has(d.code) ? 'ball' : 'disc') : d.kind === 'nebula' || d.kind === 'remnant' ? 'cloud' : 'ball'
  const across = cross(mid, add(scale(north, Math.cos(pa)), scale(east, Math.sin(pa))))
  // A thin round disc seen at inclination i shows an axis ratio of cos i.
  const q0 = Math.max(0.05, Math.min(1, (d.minor ?? d.major ?? 1) / (d.major || 1))), slope = Math.min(STEEPEST, Math.sqrt(1 - q0 * q0) / q0)
  return { d, photo, shape, mid, u, v, out: mid, radius: Math.max(((d.major || 1) / 120) * DEG, 1e-7), reach: Math.hypot(len(u), len(v)), lean: shape === 'disc' ? [slope * dot(u, across), slope * dot(v, across)] : [0, 0], q: 1 / Math.sqrt(1 + slope * slope), early }
}

/** Turns a picture so it faces a viewer who has moved, by the shortest way. */
function facing(c: Card, look: Vec3): [Vec3, Vec3] {
  const k = 1 + dot(c.out, look)
  if (k < 1e-3) return [scale(c.u, -1), c.v]
  const s = add(c.out, look), turn = (x: Vec3) => sub(x, scale(s, dot(x, look) / k))
  return [turn(c.u), turn(c.v)]
}

const m4 = new Matrix4(), a = new Vector3(), b = new Vector3(), c3 = new Vector3(), p3 = new Vector3()
function place(mesh: Mesh, x: Vec3, y: Vec3, z: Vec3, at: Vec3, k: number) {
  toThree(x, a).multiplyScalar(k); toThree(y, b).multiplyScalar(k); toThree(z, c3).multiplyScalar(k); toThree(at, p3).multiplyScalar(k)
  mesh.matrix.copy(m4.makeBasis(a, b, c3).setPosition(p3))
  mesh.matrixWorldNeedsUpdate = true
}

/** Bright parts of a photograph were clipped by its printing. On an HDR screen they get some of their light back. */
export const glowUp = (c: N): N => c.mul(t.smoothstep(0.35, 1, t.max(c.r, t.max(c.g, c.b))).pow(2).mul((peak as N).sub(1).min(3)).mul(0.9).add(1))

abstract class Slot {
  readonly mesh: Mesh
  readonly map: N
  readonly fade = t.uniform(0) as { value: number }
  /** What it shows, or is about to. */
  code: string | null = null
  size = 0
  constructor(geometry: BufferGeometry, blank: Texture) { this.map = t.texture(blank); this.mesh = new Mesh(geometry); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false }
  protected finish(m: NodeMaterial, order: number, depthTest: boolean) {
    m.transparent = true; m.blending = AdditiveBlending; m.depthWrite = false; m.depthTest = depthTest
    this.mesh.material = m; this.mesh.renderOrder = order
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as NodeMaterial).dispose() }
}

/** A photograph as it is: flat, sharp, in its place. */
class FlatSlot extends Slot {
  constructor(blank: Texture, order: number, depthTest: boolean, gain: N) {
    super(new PlaneGeometry(2, 2), blank)
    const m = new NodeMaterial()
    m.colorNode = t.vec4(glowUp(this.map.sample(t.vec2(t.uv().x, t.uv().y.oneMinus())).rgb).mul(this.fade).mul(gain), 1)
    m.side = DoubleSide
    this.finish(m, order, depthTest)
  }
}

/**
 * A photograph with depth. Light is gathered along each line of sight through a thin tilted disc, or a cloud,
 * whose light adds up to exactly the photograph when seen from Earth. How deep a cloud is, and what lies behind
 * its brightest parts, no picture can tell: that part is invented.
 */
export class VolumeSlot extends Slot {
  readonly u = {
    /** Viewer in the box, whose sides run from -1 to 1. */
    eye: t.uniform(new Vector3()), side: t.uniform(new Vector3(1, 1, 1)), lean: t.uniform(new Vector3()), q: t.uniform(1), thick: t.uniform(0.012), bulge: t.uniform(6.5), core: t.uniform(40), cloud: t.uniform(0), dust: t.uniform(1), seed: t.uniform(0),
    /** Texture pixels across, per radian on screen: picks the sharpness that suits the distance. */
    texels: t.uniform(1000), gain: t.uniform(1),
    /** Samples along each ray. Small and flat-on objects need few. */
    steps: t.uniform(16, 'int'),
  } as Record<string, N>

  constructor(blank: Texture, order: number, steps: number) {
    super(new BoxGeometry(2, 2, 2), blank)
    this.most = steps
    const u = this.u, map = this.map
    const look = (p: N, level: N) => map.sample(t.vec2(p.x.mul(0.5).add(0.5), t.float(0.5).sub(p.y.mul(0.5)))).level(level).rgb
    const m = new NodeMaterial()
    m.colorNode = t.Fn(() => {
      const o = u.eye, d = t.varying(t.positionGeometry).sub(o).toVar()
      const real = d.mul(u.side).length().toVar()
      const safe = t.select(d.abs().lessThan(t.vec3(1e-7)), t.vec3(1e-7), d).toVar()
      const lo = t.vec3(-1).sub(o).div(safe).toVar(), hi = t.vec3(1).sub(o).div(safe).toVar()
      const near = t.min(lo, hi).toVar(), far = t.max(lo, hi).toVar()
      const t0 = t.max(t.max(near.x, near.y), t.max(near.z, 0)).toVar(), t1 = t.min(far.x, t.min(far.y, far.z)).toVar()
      // Height above the disc, along the ray: h0 + h1 s, in units of the object's radius.
      const h0 = o.z.mul(u.side.z).sub(o.x.mul(u.lean.x)).sub(o.y.mul(u.lean.y)).mul(u.q).toVar()
      const h1 = d.z.mul(u.side.z).sub(d.x.mul(u.lean.x)).sub(d.y.mul(u.lean.y)).mul(u.q).toVar()
      const slab = u.thick.mul(u.bulge.mul(0.6).add(1)).mul(2.6)
      const inv = t.float(1).div(t.select(h1.abs().lessThan(1e-7), t.float(1e-7), h1)).toVar()
      const s0 = slab.negate().sub(h0).mul(inv).toVar(), s1 = slab.sub(h0).mul(inv).toVar()
      t.If(u.cloud.lessThan(0.5), () => { t0.assign(t.max(t0, t.min(s0, s1))); t1.assign(t.min(t1, t.max(s0, s1))) })
      const light = t.vec3(0).toVar()
      const straight = d.z.mul(u.side.z).abs().div(real).toVar()
      t.If(t1.greaterThan(t0), () => {
        const dt = t1.sub(t0).div(t.float(u.steps)).toVar(), dl = dt.mul(real).toVar(), through = t.vec3(1).toVar()
        const jitter = t.interleavedGradientNoise(t.screenCoordinate)
        // Seen along the line from Earth a cloud is the photograph itself. It only gains depth as the viewer moves aside.
        const aside = t.smoothstep(0.995, 0.9, straight).toVar()
        // The flat photograph, where the ray crosses the middle of the cloud.
        const flat = o.z.negate().div(safe.z).toVar(), at = o.add(d.mul(flat)).toVar()
        const within = t.step(0, flat).mul(t.step(at.x.abs(), 1)).mul(t.step(at.y.abs(), 1))
        const detail = t.log2(t.max(u.texels.mul(flat.abs()).mul(real), 1)).toVar()
        const face = look(at, detail).mul(within).toVar()
        const slant = t.max(h1.abs().div(real), 0.04).toVar()
        // Looking from Earth's side a cloud is just its photograph, so nothing has to be gathered.
        t.If(u.cloud.lessThan(0.5).or(aside.greaterThan(0.004)), () => { t.Loop({ start: 0, end: u.steps, type: 'int' }, ({ i }: N) => {
          const s = t0.add(dt.mul(t.float(i).add(jitter))).toVar(), p = o.add(d.mul(s)).toVar()
          const level = t.log2(t.max(u.texels.mul(s).mul(real), 1))
          t.If(u.cloud.lessThan(0.5), () => {
            const w = h0.add(h1.mul(s)).toVar()
            // Seen from Earth each point shows the photograph right behind it. From elsewhere, light rises straight out of
            // the disc, or stars would smear into streaks that point at Earth.
            const c = look(p.add(t.vec3(u.lean.xy.div(u.side.xy.mul(u.side.xy)).mul(w.mul(u.q).mul(aside)), 0)), level)
            const z = p.x.mul(u.lean.x).add(p.y.mul(u.lean.y))
            const r2 = p.x.mul(u.side.x).pow(2).add(p.y.mul(u.side.y).pow(2)).add(z.mul(z))
            const h = u.thick.mul(t.exp(r2.mul(u.core).negate()).mul(u.bulge).add(1)).toVar()
            const e = t.exp(w.abs().div(h).mul(2).negate()).toVar(), sech = e.mul(4).div(e.add(1).pow(2))
            light.addAssign(c.mul(sech).div(h.mul(2)).mul(u.q).mul(dl).mul(through))
            // Dust keeps to the middle of the disc and takes blue light first. The photograph already holds what Earth sees of it.
            const veil = t.exp(w.div(u.thick.mul(0.45)).pow(2).negate()).mul(t.smoothstep(0, 0.12, c.g)).mul(t.smoothstep(0.02, 0.2, r2)).mul(u.dust).mul(aside)
            through.mulAssign(t.exp(t.vec3(0.75, 1, 1.35).mul(veil).mul(dl).mul(-5)))
          }).Else(() => {
            const c = look(p, level.add(aside.mul(0.9)))
            const q = t.vec3(p.xy.mul(u.side.xy), p.z.mul(u.side.z)).toVar()
            const relief = lattice(t.vec3(q.xy.mul(2.1), u.seed)).sub(0.5).mul(0.6).add(lattice(t.vec3(q.xy.mul(7.3), u.seed)).sub(0.5).mul(0.22))
            const puff = lattice(q.mul(3.6).add(u.seed)).mul(0.5).add(lattice(q.mul(8.9).add(u.seed)).mul(0.3)).add(lattice(q.mul(21.3).add(u.seed)).mul(0.2))
            const body = t.exp(q.z.sub(relief).div(0.27).pow(2).negate()).div(0.27 * Math.sqrt(Math.PI))
            light.addAssign(c.mul(body).mul(t.smoothstep(0.34, 0.68, puff).mul(1.95)).mul(dl))
          })
        }) })
        // A real disc is too dusty to dim as much as thin gas would when it turns to face the viewer.
        t.If(u.cloud.lessThan(0.5), () => { light.mulAssign(t.pow(slant.div(u.q), 0.6).clamp(0.25, 2)) }).Else(() => { 
          // Looking along the cloud passes through more of it than Earth does; its own dust keeps that from burning out.
          const top = t.max(light.r, t.max(light.g, light.b))
          light.assign(t.mix(face, light.div(top.mul(0.75).add(1)).mul(1.15), aside))
        })
      })
      return t.vec4(glowUp(light).mul(this.fade).mul(u.gain), 1)
    })()
    m.side = BackSide
    this.finish(m, order, false)
  }

  private readonly most: number
  /** `at` is the middle from the viewer; `x`, `y` half the picture, `out` its depth direction, all in one unit; `radius` too. */
  set(at: Vec3, x: Vec3, y: Vec3, out: Vec3, radius: number, lean: [number, number], q: number, depth: number, pixel: number, width: number) {
    const lx = len(x), ly = len(y), dz = depth * radius, u = this.u
    place(this.mesh, x, y, scale(out, dz), at, 150_000 / (len(at) + lx + ly + dz))
    u.eye.value.set(-dot(at, x) / (lx * lx), -dot(at, y) / (ly * ly), -dot(at, out) / dz)
    u.side.value.set(lx / radius, ly / radius, depth)
    u.lean.value.set(lean[0] / radius, lean[1] / radius, 0)
    u.q.value = q
    u.texels.value = ((pixel * radius) / (2 * lx)) * width
    // Flat on, a ray crosses a thin disc at once. Along the disc it needs every step.
    const far = Math.max(len(at), 1e-9), px = radius / far / pixel, slant = Math.abs(dot(at, norm(cross(add(x, scale(out, lean[0])), add(y, scale(out, lean[1])))))) / far
    const need = u.cloud.value > 0.5 ? 0.75 : Math.min(1, 0.3 + 0.7 * (1 - slant) ** 1.5)
    // Steps wider than about 1.25 thicknesses of the disc miss its bright middle, and the dither shows as a weave.
    const least = u.cloud.value > 0.5 ? 6 : Math.ceil((5.2 * (1 + 0.6 * u.bulge.value)) / 1.25)
    u.steps.value = Math.round(Math.max(least, this.most * need * Math.min(1, 0.35 + px / 700)))
  }
}

interface View { eye: Vec3; forward: Vec3; /** Cosine of the widest angle on screen. */ edge: number; /** Device pixels per radian. */ ppr: number; now: number; dt: number; limit: number }
/** Radius on screen, in device pixels, from which the small picture in the atlas is no longer enough. */
const SHARP_FROM = 46
/** The same from which depth can be seen. Below it a tilted card looks alike and costs almost nothing. */
const DEEP_FROM = 130

/** Shows the few largest photographs in view at the sharpness the screen can use, and tells the atlas layer to hide its copies. */
export class PhotoLayer {
  readonly cards: Card[]
  private readonly flat: FlatSlot[]
  private readonly deep: VolumeSlot[]
  private readonly textures: TextureStore
  readonly gain = t.uniform(1) as { value: number }
  /** Radius, device pixels, below which the atlas layer still draws an object enlarged. */
  least: (code: string) => number = () => 0
  private readonly dim: (code: string, k: number) => void

  /** `solid` places objects at their true distances and gives them depth; otherwise all hang on the sky. */
  constructor(cards: Card[], textures: TextureStore, solid: boolean, order: number, depthTest: boolean, steps: number, dim: (code: string, k: number) => void) {
    this.cards = cards; this.textures = textures; this.dim = dim
    this.flat = Array.from({ length: solid ? 5 : 9 }, () => new FlatSlot(textures.dark, order, depthTest, this.gain))
    this.deep = solid ? Array.from({ length: 4 }, () => new VolumeSlot(textures.dark, order, steps)) : []
    this.slots = [...this.flat, ...this.deep]
  }
  readonly slots: Slot[]
  get meshes() { return this.slots.map((s) => s.mesh) }
  hide() { for (const s of this.slots) s.mesh.visible = false }

  update(v: View, on = true) {
    if (!on) { for (const s of this.slots) { if (s.code) this.dim(s.code, 1); s.code = null; s.mesh.visible = false; s.fade.value = 0 } return }
    const seen: { c: Card; at: Vec3; far: number; px: number }[] = []
    for (const c of this.cards) {
      const dist = this.deep.length ? c.d.distPc! : 1
      const at = this.deep.length ? sub(scale(c.mid, dist), v.eye) : c.mid, far = Math.max(len(at), 1e-9), wide = (c.reach * dist) / far
      const px = wide * v.ppr
      if (px < SHARP_FROM || px < this.least(c.d.code)) continue
      const off = dot(at, v.forward) / far
      if (wide < 1 && off < v.edge && Math.acos(Math.max(-1, off)) - Math.atan(wide) > Math.acos(v.edge)) continue
      seen.push({ c, at, far, px })
    }
    seen.sort((x, y) => y.px - x.px)
    const solid = (x: (typeof seen)[number]) => this.deep.length > 0 && x.c.shape !== 'ball' && x.px > DEEP_FROM
    for (const [slots, list] of [[this.flat, seen.filter((x) => !solid(x))], [this.deep, seen.filter(solid)]] as const) {
      const want = list.slice(0, slots.length), free = slots.filter((s) => !want.some((x) => x.c.d.code === s.code))
      for (const [rank, x] of want.entries()) {
        let s = slots.find((y) => y.code === x.c.d.code)
        if (!s) {
          s = free.pop()!
          if (s.code) this.dim(s.code, 1)
          s.code = x.c.d.code; s.size = 0; s.fade.value = 0
        }
        // One 4096-pixel picture takes 90 MB of graphics memory, so only the largest gets it.
        this.show(s, x, rank === 0 && slots === (this.deep.length && !seen.some((y) => !solid(y) && y.px > x.px) ? this.deep : this.flat) ? v : { ...v, limit: Math.min(v.limit, 2048) })
      }
      for (const s of free) if (s.code) { this.dim(s.code, 1); s.code = null; s.fade.value = 0 }
    }
    // Whoever shows the whole layer shows its unused places as well. An empty volume around the viewer would gather
    // light over the full screen for nothing.
    for (const s of this.slots) s.mesh.visible = s.code !== null && s.size > 0
  }

  private show(s: Slot, x: { c: Card; at: Vec3; far: number; px: number }, v: View) {
    const { c, at } = x, p = c.photo, code = c.d.code
    const wanted = photoSize(p, x.px * 1.5, v.limit), name = `photo/${photoSlug(code)}`
    const have = this.textures.peek(name, wanted, v.now)
    if (have && have.size !== s.size) { s.map.value = have.texture; s.size = have.size }
    if (!have || have.size < wanted) {
      // Something small first, so a slow connection still shows a picture at once.
      void this.textures.request(name, have ? wanted : p.sizes[0])
    }
    if (!s.size) return
    s.fade.value = Math.min(1, s.fade.value + v.dt / 0.45)
    this.dim(code, 1 - s.fade.value)
    const dist = this.deep.length ? c.d.distPc! : 1
    if (s instanceof VolumeSlot) {
      const cloud = c.shape === 'cloud', width = p.aspect >= 1 ? s.size : s.size * p.aspect
      const lean = c.lean, depth = cloud ? 0.95 : (Math.abs(lean[0]) + Math.abs(lean[1])) / c.radius + 0.4 / c.q
      // A cloud's depth follows its picture, which can be much larger than the size in the catalogue.
      const radius = (cloud ? Math.min(len(c.u), len(c.v)) : c.radius) * dist
      s.u.cloud.value = cloud ? 1 : 0
      s.set(at, scale(c.u, dist), scale(c.v, dist), c.out, radius, [lean[0] * dist, lean[1] * dist], c.q, depth, 1 / v.ppr, width)
      s.u.seed.value = (p.cell % 61) * 1.7; s.u.gain.value = this.gain.value
    } else {
      const [ux, vx] = !this.deep.length ? [c.u, c.v] : c.shape === 'disc' ? [add(c.u, scale(c.out, c.lean[0])), add(c.v, scale(c.out, c.lean[1]))] : facing(c, scale(at, 1 / x.far))
      place(s.mesh, scale(ux, dist), scale(vx, dist), cross(ux, vx), at, 150_000 / (x.far + c.reach * dist))
    }
  }

  dispose() { for (const s of this.slots) s.dispose() }
}
