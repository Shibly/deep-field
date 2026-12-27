import { BackSide, Mesh, MeshBasicNodeMaterial, Matrix4, Quaternion, SphereGeometry, type Texture, Vector3 } from 'three/webgpu'
import { type DeepSky, type SkyData, deepName, skyDirection, starName } from '../data/skydata.ts'
import { type AltAz, type LocalFrame, altAz, constellationAt, fromAltAz, localFrame, magnitude, raDecOf, sunShowing } from '../ephemeris/observe.ts'
import { AU, DEG, TAU, type Vec3, add, angleBetween, dot, len, norm, scale, sub, wrapPi } from '../ephemeris/vec.ts'
import type { Settings } from '../state/store.ts'
import { lookQuaternion } from './camera.ts'
import { toThree } from './frame.ts'
import { GlowField } from './glow.ts'
import type { LineBatch, PointBatch } from './lines.ts'
import { type AtmosphereMaterial, HULL, createAtmosphereMaterial } from './materials/atmosphere.ts'
import type { Mark } from './overlay.ts'
import { type Card, PhotoLayer, cardOf } from './photoLayer.ts'
import { UNIT } from './scale.ts'
import { type N, fbm, t } from './shading.ts'
import { Showcase } from './showcase.ts'
import { SKY_RADIUS, type Sky } from './sky.ts'
import type { TextureStore } from './textures.ts'
import type { BodyState, World } from './world.ts'

const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
const EYE_M = 2
const DOME = 1000
const LINE_R = 100_000
const R2D = 1 / DEG
const mixStep = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }

/** Constellation lines as pairs of points on a distant sphere. */
export function figureLines(data: SkyData): { a: Vector3; b: Vector3 }[] {
  const at = (p: [number, number]) => toThree(skyDirection(...p)).multiplyScalar(LINE_R)
  return data.constellations.flatMap((c) => c.lines.flatMap((l) => l.slice(1).map((p, i) => ({ a: at(l[i]), b: at(p) }))))
}

export interface Aim { alt: number; az: number; fov: number; con: string; sunAlt: number }

/** Magnitudes lost to the glow of the sky, for a Sun this many degrees above the horizon. */
export function skyGlow(sunAlt: number): number {
  const p: [number, number][] = [[-18, 0], [-12, 0.7], [-9, 1.8], [-6, 3.4], [-3, 5.6], [0, 8.2], [6, 10.6]]
  if (sunAlt <= p[0][0]) return 0
  for (let i = 1; i < p.length; i++) if (sunAlt < p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (sunAlt - p[i - 1][0])) / (p[i][0] - p[i - 1][0])
  return p[p.length - 1][1]
}

function domeMaterialFor(s: BodyState, steps: number): AtmosphereMaterial | null {
  return s.body.look.atmosphere && ['earth', 'mars'].includes(s.body.id) ? createAtmosphereMaterial(s.body.look.atmosphere, steps) : null
}

/** The sky from a place on a world's surface, at true distances, with a camera that turns but never leaves the ground. */
export class Planetarium {
  spot = { lat: 51.48, lon: 0 }
  ground = 'earth'
  frame!: LocalFrame
  /** Observer in heliocentric scene units. */
  eye: Vec3 = [0, 0, 0]
  /** Object the view follows as the sky turns. */
  tracked: string | null = null
  private az = 180
  private alt = 24
  private fov = 78
  private goal = { az: 180, alt: 24, fov: 78 }
  private flight: { t: number; seconds: number; from: Vec3; fov: number; to: string } | null = null
  private readonly planets: PointBatch
  private readonly glow: GlowField
  private readonly photos: PhotoLayer
  readonly showcase: Showcase
  private readonly earthMesh: Mesh
  private readonly groundUniforms = { light: t.uniform(0), haze: t.uniform(new Vector3()), tint: t.uniform(new Vector3(0.1, 0.1, 0.08)), edge: t.uniform(0.001) } as { light: { value: number }; haze: { value: Vector3 }; tint: { value: Vector3 }; edge: { value: number } }
  private readonly dome = new Mesh(new SphereGeometry(1, 128, 64))
  private readonly airs = new Map<string, AtmosphereMaterial | null>()
  private readonly q = new Quaternion()
  private mags = new Map<string, number>()
  private magsAt = -Infinity
  private readonly figures: { a: Vector3; b: Vector3 }[]
  sunAlt = -90
  /** How far the bright sky drowns lines and names, 1 at night. */
  private wash = 1
  /** Share of the Sun not hidden by a nearer world. */
  showing = 1
  private readonly world: World
  private readonly sky: Sky
  readonly data: SkyData
  private readonly airSteps: number

  constructor(world: World, sky: Sky, data: SkyData, airSteps: number, logDepth: boolean, textures: TextureStore, atlas: Texture | null) {
    this.world = world; this.sky = sky; this.data = data; this.airSteps = airSteps
    this.planets = sky.batch(PLANETS.length)
    PLANETS.forEach((id, i) => { this.planets.tint.setXYZW(i, ...({ mars: [1, 0.62, 0.4], saturn: [1, 0.9, 0.7], jupiter: [1, 0.95, 0.86], uranus: [0.7, 0.95, 1], neptune: [0.6, 0.75, 1], earth: [0.65, 0.8, 1] }[id] as [number, number, number] ?? [1, 0.97, 0.9]), 1) })
    const cards = atlas ? data.deep.map(cardOf).filter((c): c is Card => c !== null) : []
    this.glow = new GlowField(data.deep, false, -140, !logDepth, atlas, logDepth)
    this.showcase = new Showcase(cards, this.glow)
    this.photos = new PhotoLayer(cards, textures, false, -139, !logDepth, 0, (code, k) => this.glow.dim(code, k))
    this.photos.least = this.showcase.leastDevice
    this.figures = figureLines(data)
    this.earthMesh = new Mesh(new SphereGeometry(500, 128, 24, 0, TAU, Math.PI / 2, Math.PI / 2), this.groundMaterial())
    this.earthMesh.renderOrder = 60; this.earthMesh.frustumCulled = false
    this.dome.renderOrder = 50; this.dome.frustumCulled = false
  }

  get meshes() { return [this.planets.mesh, this.glow.mesh, ...this.photos.meshes, this.dome, this.earthMesh] }
  get batches() { return [this.planets] }
  /** Still easing toward a new arrangement, so the picture has to be redrawn. */
  get busy() { return this.showcase.busy }

  /** Nebulae and galaxies behind the Solar System, where their places on the sky are the same as from the ground. */
  backdrop(o: Settings, v: { ppr: number; ratio: number; now: number; dt: number }) {
    const u = this.glow.uniforms
    u.pixel.value = 1 / v.ppr; u.ratio.value = v.ratio
    u.gain.value = 0.2; u.photo.value = 0.42; u.big.value = 0.62
    this.glow.mesh.visible = o.deepSky
    this.showcase.update({ eye: null, ...v, size: 0.72, most: 110 }, o.deepSky && o.enlarge)
    this.photos.update({ eye: this.eye, forward: [1, 0, 0], edge: 1, limit: 0, ...v }, false)
  }

  /** Names for the few best known of them, and for the one under the pointer. */
  backdropMarks(o: Settings, selected: string | null, hovered: string | null, project: (d: Vec3) => { x: number; y: number } | null): Mark[] {
    const out: Mark[] = []
    let named = 0
    for (const d of this.showcase.shown()) {
      const chosen = d.id === selected || d.id === hovered
      if (!chosen && (!o.deepSkyNames || named++ >= 26)) continue
      const p = project(d.dir)
      if (p) out.push({ id: d.id, text: deepName(d), x: p.x, y: p.y, r: this.showcase.least(d.code) * 0.62, color: '#eceae4', tint: 'ice', priority: chosen ? 1e8 : 10 - d.rank, alpha: chosen ? 1 : 0.62, selected: d.id === selected, dot: false, size: 12, anchor: 'right' })
    }
    const d = selected && !out.some((m) => m.id === selected) ? this.data.deepById.get(selected) : null, p = d && project(d.dir)
    if (d && p) out.push({ id: d.id, text: deepName(d), x: p.x, y: p.y, r: 5, color: '#eceae4', tint: 'ice', priority: 1e8, alpha: 1, selected: true, dot: true, size: 12, anchor: 'right' })
    return out
  }

  pickBackdrop(x: number, y: number, project: (d: Vec3) => { x: number; y: number } | null): string | null {
    let best: string | null = null, near = 1
    for (const d of this.showcase.shown()) { const p = project(d.dir), r = p && Math.hypot(p.x - x, p.y - y) / Math.max(12, this.showcase.least(d.code) * 0.8); if (r !== null && r < near) { near = r; best = d.id } }
    return best
  }

  private groundMaterial() {
    const u = this.groundUniforms as N
    const m = new MeshBasicNodeMaterial()
    const d = t.normalize(t.positionLocal).toVar()
    const down = t.max(d.y.negate(), 0.0004).toVar()
    // Texture of a flat plain seen from standing height, fading out before it can shimmer.
    const p = d.xz.div(down)
    const near = t.smoothstep(0.02, 0.35, down)
    const grain = fbm(t.vec3(p.mul(1.7), 0.5), 4).sub(0.5).mul(near).mul(0.7).add(1)
    const haze = t.exp(down.mul(-26))
    m.colorNode = t.vec4(u.tint.mul(grain).mul(u.light).add(u.haze.mul(haze)), t.smoothstep(0, u.edge, down.sub(0.0004)))
    m.transparent = true
    m.side = BackSide
    m.depthTest = false; m.depthWrite = false
    return m
  }

  /** Current direction of anything the sky can hold, or null when it has none. */
  direction(id: string): Vec3 | null {
    const s = this.data.star.get(id)
    if (s) return this.sky.direction(s)
    const d = this.data.deepById.get(id)
    if (d) return d.dir
    if (id.startsWith('con:')) { const c = this.data.con.get(id.slice(4)); return c ? skyDirection(...c.at) : null }
    const b = this.world.states.get(id)
    return b && id !== this.ground ? norm(sub(b.drawn, this.eye)) : null
  }

  altAzOf(id: string): AltAz | null { const d = this.direction(id); return d && altAz(d, this.frame) }

  /** Width of view that suits an object: close for `near`, with its surroundings otherwise. */
  private widthFor(id: string, near: boolean): number {
    const d = this.data.deepById.get(id)
    if (!near) return id.startsWith('con:') ? 48 : Math.min(this.goal.fov, d ? 24 : 40)
    if (d) return Math.min(60, Math.max(0.05, ((d.major ?? 4) / 60) * 2.6))
    if (id.startsWith('con:')) return 48
    const b = this.world.states.get(id)
    if (b) return Math.min(50, Math.max(0.003, (b.radius / len(sub(b.drawn, this.eye))) * R2D * (b.body.look.ring ? 9 : id === 'jupiter' ? 24 : 5.5)))
    return 6
  }

  look(id: string, near = false, seconds = 1.6, fov?: number) {
    if (!this.direction(id)) return
    this.goal.fov = fov ?? this.widthFor(id, near)
    this.flight = { t: 0, seconds: Math.max(0.01, seconds), from: fromAltAz(this.alt, this.az, this.frame), fov: this.fov, to: id }
    this.tracked = id
  }

  face(az: number, alt: number, fov: number) { this.tracked = null; this.flight = null; this.goal = { az, alt, fov } }
  jump(az: number, alt: number, fov: number) { this.face(az, alt, fov); this.az = az; this.alt = alt; this.fov = fov }
  get aimed() { return this.goal }

  turn(dx: number, dy: number) {
    this.tracked = null; this.flight = null
    const k = this.fov
    this.goal.az = (this.goal.az - (dx * k) / Math.max(0.15, Math.cos(this.goal.alt * DEG)) + 720) % 360
    this.goal.alt = Math.max(-89, Math.min(89, this.goal.alt + dy * k))
  }
  zoom(amount: number) { this.goal.fov = Math.max(0.003, Math.min(115, this.goal.fov * Math.exp(-amount * 0.9))) }

  /** Moves the observer with the turning world. Call after the bodies have been placed. */
  stand() {
    const s = this.world.get(this.ground)
    this.frame = localFrame(s.orientation, s.body.radii, this.spot)
    this.eye = add(s.drawn, scale(add(this.frame.offset, scale(this.frame.up, EYE_M)), 1 / UNIT))
  }

  /** Turns the view and returns the camera rotation. */
  aim(dt: number, still: boolean, out: Quaternion): number {
    const rate = still ? 60 : 10
    const target = this.tracked ? this.direction(this.tracked) : null
    const f = this.flight
    if (f && target) {
      f.t = Math.min(1, f.t + dt / (still ? 0.01 : f.seconds))
      const k = f.t * f.t * f.t * (f.t * (6 * f.t - 15) + 10)
      const angle = angleBetween(f.from, target)
      const dir = angle < 1e-5 ? target : norm(add(scale(f.from, Math.sin((1 - k) * angle)), scale(target, Math.sin(k * angle))))
      const a = altAz(angle > 3.1 ? norm(add(dir, scale(this.frame.up, 0.02))) : dir, this.frame)
      this.alt = a.alt; this.az = a.az
      this.fov = Math.exp(Math.log(f.fov) + (Math.log(this.goal.fov) - Math.log(f.fov)) * k)
      if (f.t >= 1) this.flight = null
      this.goal.alt = a.alt; this.goal.az = a.az
    } else {
      if (target) { const a = altAz(target, this.frame); this.goal.alt = this.alt = a.alt; this.goal.az = this.az = a.az }
      const k = 1 - Math.exp(-rate * dt)
      this.az = (this.az + wrapPi((this.goal.az - this.az) * DEG) * R2D * k + 360) % 360
      this.alt += (this.goal.alt - this.alt) * k
      this.fov = Math.exp(Math.log(this.fov) + (Math.log(this.goal.fov) - Math.log(this.fov)) * k)
    }
    lookQuaternion(fromAltAz(this.alt, this.az, this.frame), this.frame.up, out)
    return this.fov
  }

  aimReport(): Aim {
    const { ra, dec } = raDecOf(fromAltAz(this.alt, this.az, this.frame))
    return { alt: this.alt, az: this.az, fov: this.fov, con: constellationAt(ra, dec), sunAlt: this.sunAlt }
  }

  /** Light, limits and backdrop for this moment. `ppr` is device pixels per radian. */
  light(ms: number, o: Settings, ppr: number, v: { edge: number; now: number; dt: number; limit: number; ratio: number }) {
    const { up, north, east } = this.frame
    const south = scale(north, -1)
    const e = toThree(east), y = toThree(up), z = toThree(south)
    this.q.setFromRotationMatrix(new Matrix4().makeBasis(e, y, z))
    const sunState = this.world.get('sun')
    const toSun = sub(sunState.drawn, this.eye), away = len(toSun), sun = scale(toSun, 1 / away)
    this.sunAlt = Math.asin(dot(sun, up)) * R2D
    const sunR = sunState.radius / away
    this.showing = 1
    for (const s of this.world.list) {
      if (s === sunState || s.hidden || s.body.id === this.ground || s.body.minor || s.body.kind === 'probe') continue
      const d = sub(s.drawn, this.eye), l = len(d)
      if (l < away && s.radius / l > sunR * 0.3) this.showing = Math.min(this.showing, sunShowing(sunR, s.radius / l, angleBetween(d, sun)))
    }
    const ground = this.world.get(this.ground)
    if (!this.airs.has(this.ground)) this.airs.set(this.ground, domeMaterialFor(ground, Math.max(16, this.airSteps * 2)))
    const air = this.airs.get(this.ground)!
    const day = o.daylight && !!air
    this.dome.visible = day && this.sunAlt > -19
    // Eyes and cameras open up as the light goes, which keeps dusk visible for as long as it really is.
    const adapt = Math.exp(3.6 * mixStep(4, -11, this.sunAlt))
    const dim = Math.max(0.0035, this.showing) ** 0.62
    if (air && this.dome.visible) {
      this.dome.material = air.inside
      const eye = 1 + 60 / (ground.body.radii[0] * 1000)
      air.uniforms.eye.value.set(0, eye, 0)
      air.uniforms.sun.value.set(dot(sun, east), dot(sun, up), dot(sun, south))
      air.uniforms.gain.value = adapt * dim * (this.ground === 'mars' ? 3.2 : 0.72)
      // Light scattered more than once, which turns the sky blue after sunset. Fitted by eye to photographs.
      const dusk = mixStep(-15, -3, this.sunAlt) * (1 - 0.75 * mixStep(-2, 14, this.sunAlt)) * dim
      if (this.ground === 'earth') air.uniforms.ambient.value.set(0.12 * dusk, 0.21 * dusk, 0.46 * dusk); else air.uniforms.ambient.value.set(0.1 * dusk, 0.07 * dusk, 0.055 * dusk)
      const look = ground.body.look.atmosphere!
      this.dome.scale.setScalar(DOME * (1 + look.height) * HULL)
      this.dome.quaternion.copy(this.q)
      this.dome.position.copy(y).multiplyScalar(-DOME * eye)
    }
    const totality = this.showing < 0.004
    const glow = day ? skyGlow(totality ? Math.min(this.sunAlt, -6) : this.sunAlt) : 0
    const zoomed = 2.4 * Math.log10(78 / Math.max(this.fov, 0.3))
    const limit = 6.3 + Math.max(-0.4, zoomed) - glow * (1 - 0.25 * Math.min(1, Math.max(0, zoomed / 4)))
    this.sky.uniforms.limit.value = limit
    this.sky.uniforms.gain.value = 2.1
    this.wash = Math.exp(-glow * 0.16)
    this.sky.uniforms.glow.value = 0.24 * Math.exp(-glow * 1.1) * (0.1 + 0.9 * mixStep(3, 42, this.fov))
    this.glow.uniforms.gain.value = 0.34 * Math.exp(-glow * 1.1)
    this.glow.uniforms.pixel.value = 1 / ppr
    this.glow.mesh.visible = o.deepSky
    // A long exposure shows far more than the eye, so photographs come up to full light only as the view closes in on them.
    const exposure = (0.42 + 0.83 * mixStep(45, 6, this.fov)) * Math.exp(-glow * 0.95)
    this.glow.uniforms.photo.value = this.photos.gain.value = exposure
    this.glow.uniforms.big.value = Math.max(exposure, 0.95 * Math.exp(-glow * 0.95)); this.glow.uniforms.ratio.value = v.ratio
    this.showcase.update({ eye: null, ppr, ratio: v.ratio, size: 1, most: Math.round(130 * (78 / Math.max(this.fov, 1)) ** 1.1), now: v.now, dt: v.dt }, o.deepSky && o.enlarge)
    this.photos.update({ eye: this.eye, forward: fromAltAz(this.alt, this.az, this.frame), ppr, ...v }, o.deepSky && o.photos && exposure > 0.004)

    const g = this.groundUniforms
    this.earthMesh.visible = o.ground
    this.earthMesh.quaternion.copy(this.q)
    const c = parseInt(ground.body.look.color.slice(1), 16)
    if (this.ground === 'earth') g.tint.value.set(0.075, 0.085, 0.05)
    else { const k = this.ground === 'mars' ? 0.3 : 0.45; g.tint.value.set(((c >> 16) / 255) ** 2.2 * k, (((c >> 8) & 255) / 255) ** 2.2 * k, ((c & 255) / 255) ** 2.2 * k) }
    const sunny = Math.max(0, Math.sin(this.sunAlt * DEG)) * 1.5 * this.showing
    g.light.value = Math.max(0.035, day ? sunny + 0.32 * mixStep(-9, 6, this.sunAlt) * dim : sunny)
    const h = day ? (0.18 * mixStep(-14, -2, this.sunAlt) + 0.82 * mixStep(-3, 12, this.sunAlt)) * dim : 0
    if (this.ground === 'mars') g.haze.value.set(0.34 * h, 0.2 * h, 0.12 * h); else g.haze.value.set(0.2 * h, 0.25 * h, 0.32 * h + 0.004)
    g.edge.value = Math.max(1e-6, 1.6 / ppr)

    // Magnitudes change over days, so a few times a second is plenty.
    if (Math.abs(ms - this.magsAt) > 600_000) {
      this.magsAt = ms
      const earth = this.world.get('earth').drawn
      for (const id of PLANETS) {
        if (id === this.ground) continue
        const p = this.world.get(id).drawn, d = len(sub(p, this.eye))
        const m = id === 'earth' ? -3.99 + 5 * Math.log10((len(p) * UNIT * d * UNIT) / (AU * AU)) : (magnitude(id, ms)?.mag ?? 9) + (this.ground === 'earth' ? 0 : 5 * Math.log10(d / len(sub(p, earth))))
        this.mags.set(id, m)
      }
    }
    PLANETS.forEach((id, i) => {
      const s = this.world.get(id), rel = sub(s.drawn, this.eye), l = len(rel)
      const px = (s.radius / l) * ppr
      const v = toThree(scale(rel, SKY_RADIUS / l))
      this.planets.place.setXYZW(i, v.x, v.y, v.z, id === this.ground ? 99 : (this.mags.get(id) ?? 99) + Math.max(0, px - 1.5) * 3)
    })
    this.planets.place.needsUpdate = true
  }

  magnitudeOf(id: string) { return this.mags.get(id) }

  drawLines(batch: LineBatch, o: Settings, ratio: number, selected: string | null) {
    const seg = (a: Vec3, b: Vec3, alpha: number, c: [number, number, number], w = 0.35) => {
      const p = toThree(a), q = toThree(b)
      batch.add(p.x * LINE_R, p.y * LINE_R, p.z * LINE_R, alpha, q.x * LINE_R, q.y * LINE_R, q.z * LINE_R, alpha, c[0], c[1], c[2], w * ratio)
    }
    const near = Math.min(1, Math.max(0, (this.fov - 2) / 10))
    if (o.constellations && near > 0) for (const f of this.figures) batch.add(f.a.x, f.a.y, f.a.z, 0.3 * near * this.wash, f.b.x, f.b.y, f.b.z, 0.3 * near * this.wash, 0.32, 0.52, 0.64, 0.35 * ratio)
    if (selected?.startsWith('con:')) for (const l of this.data.con.get(selected.slice(4))?.lines ?? []) for (let i = 1; i < l.length; i++) seg(skyDirection(...l[i - 1]), skyDirection(...l[i]), 0.95, [0.87, 0.45, 0.1], 0.6)
    const { up, north, east } = this.frame
    const net = (x: Vec3, y: Vec3, z: Vec3, color: [number, number, number], alpha: number) => {
      const at = (lon: number, lat: number): Vec3 => add(add(scale(x, Math.cos(lat) * Math.cos(lon)), scale(y, Math.cos(lat) * Math.sin(lon))), scale(z, Math.sin(lat)))
      for (let lat = -75; lat <= 75; lat += 15) for (let i = 0; i < 72; i++) seg(at((i / 72) * TAU, lat * DEG), at(((i + 1) / 72) * TAU, lat * DEG), lat === 0 ? alpha * 1.9 : alpha, color)
      for (let i = 0; i < 24; i++) for (let lat = -75; lat < 75; lat += 5) seg(at((i / 24) * TAU, lat * DEG), at((i / 24) * TAU, (lat + 5) * DEG), alpha, color)
    }
    if (o.gridHorizon) net(north, east, up, [0.6, 0.56, 0.45], 0.2)
    if (o.gridEquator) net(skyDirection(0, 0), skyDirection(90, 0), skyDirection(0, 90), [0.3, 0.5, 0.7], 0.22)
    if (o.gridEcliptic) for (let i = 0; i < 180; i++) { const a = (i / 180) * TAU, b = ((i + 1) / 180) * TAU; seg([Math.cos(a), Math.sin(a), 0], [Math.cos(b), Math.sin(b), 0], 0.55, [0.75, 0.6, 0.35], 0.45) }
    if (!o.ground) for (let i = 0; i < 180; i++) { const a = (i / 180) * TAU, b = ((i + 1) / 180) * TAU; seg(add(scale(north, Math.cos(a)), scale(east, Math.sin(a))), add(scale(north, Math.cos(b)), scale(east, Math.sin(b))), 0.5, [0.6, 0.56, 0.45], 0.45) }
  }

  /** Limits for naming and picking: objects fainter than this are passed over. */
  private get starLabelLimit() { return Math.min(8, 1.75 + 2.9 * Math.log10(78 / Math.max(0.5, this.fov)) * 1.25) }
  private get deepLabelLimit() { return 4.6 + 3.6 * Math.log10(78 / Math.max(0.5, this.fov)) * 1.15 }

  marks(o: Settings, selected: string | null, project: (d: Vec3) => { x: number; y: number } | null, bodyMarks: Mark[]): Mark[] {
    const out: Mark[] = []
    const above = (d: Vec3) => !o.ground || dot(d, this.frame.up) > -0.002
    const visible = this.sky.uniforms.limit.value
    for (const m of bodyMarks) { const d = this.direction(m.id); if (d && above(d)) out.push(m) }
    const put = (id: string, text: string, d: Vec3, extra: Partial<Mark>) => {
      if (!above(d)) return
      const p = project(d)
      if (p) out.push({ id, text, x: p.x, y: p.y, r: 2, color: '#eceae4', priority: 0, alpha: 0.8, selected: id === selected, dot: false, size: 12, anchor: 'right', ...extra })
    }
    const stars = this.data.stars, limit = Math.min(this.starLabelLimit, visible)
    if (o.starNames) for (let i = 0; i < stars.length && stars[i].mag < limit; i++) {
      const s = stars[i]
      if (!s.name && (this.fov > 24 || !(s.bayer || s.flam)) && s.id !== selected) continue
      put(s.id, starName(s, this.data.con), this.sky.dirs[i], { priority: 40 - s.mag, alpha: Math.min(0.85, (limit - s.mag) * 1.6) })
    }
    if (o.constellationNames && this.fov > 14) for (const c of this.data.constellations) if (c.rank <= (this.fov > 60 ? 2 : 3)) put(`con:${c.id}`, c.name, skyDirection(...c.at), { priority: 20 - c.rank, alpha: 0.6 * Math.sqrt(this.wash), color: '#9cc7da', tint: 'ice', anchor: 'center', size: 13, r: 0 })
    // The list is in order of brightness, so it can stop at the first one too faint.
    const faintest = Math.min(this.deepLabelLimit, visible + 2), codes = this.fov < 8
    if (o.deepSky && o.deepSkyNames) for (const d of this.data.deep) {
      if (d.rank > Math.max(faintest, 11)) break
      const big = this.showcase.least(d.code)
      if (!big && (d.rank > faintest || !(d.messier || d.name || codes))) continue
      put(d.id, deepName(d), d.dir, { priority: 30 - d.rank + (d.messier ? 5 : 0) + (big ? 4 : 0), alpha: 0.95, tint: 'ice', r: this.radiusOf(d) })
    }
    const c = selected && !out.some((m) => m.id === selected) ? this.direction(selected) : null
    if (c && selected) {
      const s = this.data.star.get(selected), d = this.data.deepById.get(selected)
      if (s) put(selected, starName(s, this.data.con), c, { priority: 1e9, alpha: 1 })
      else if (d) put(selected, deepName(d), c, { priority: 1e9, alpha: 1, r: this.radiusOf(d) })
      else if (selected.startsWith('con:')) put(selected, this.data.con.get(selected.slice(4))?.name ?? '', c, { priority: 1e9, alpha: 1, anchor: 'center', r: 0 })
    }
    if (this.fov > 6) {
      const names = ['N', '', 'NE', '', 'E', '', 'SE', '', 'S', '', 'SW', '', 'W', '', 'NW', '']
      names.forEach((n, i) => { if (n) { const p = project(fromAltAz(-0.6, i * 22.5, this.frame)); if (p) out.push({ id: `guide:${n}`, text: n, x: p.x, y: p.y + 12, r: 0, color: '#aaa79f', priority: 1e8, alpha: n.length === 1 ? 1 : 0.6, selected: false, dot: false, passive: true, anchor: 'center', size: n.length === 1 ? 16 : 12 }) } })
    }
    return out
  }

  private ppr = 1000
  /** Radius on screen, CSS pixels, as drawn. */
  private radiusOf(d: DeepSky) { return Math.max(4, this.pixelsOf(d) * 0.5, this.showcase.least(d.code) * 0.62) }
  private pixelsOf(d: DeepSky) { return ((d.major ?? 1) / 60) * DEG * this.ppr }

  /** Outlines in the style of a printed star atlas: ellipses for galaxies, dashes for open clusters, crossed circles for globulars. */
  symbols(g: CanvasRenderingContext2D, o: Settings, w: number, h: number, ppr: number, project: (d: Vec3) => { x: number; y: number } | null) {
    this.ppr = ppr
    if (!o.deepSky || !o.deepSkyNames) return
    const limit = Math.min(this.deepLabelLimit + 1.2, this.sky.uniforms.limit.value + 3)
    g.lineWidth = 1
    g.strokeStyle = 'rgb(156,199,218)'
    for (const d of this.data.deep) {
      if (d.rank > limit) break
      const dir = d.dir
      if (this.showcase.least(d.code)) continue
      if (o.ground && dot(dir, this.frame.up) < 0) continue
      const p = project(dir)
      if (!p || p.x < -50 || p.y < -50 || p.x > w + 50 || p.y > h + 50) continue
      const a = Math.max(4, this.pixelsOf(d) / 2), b = d.kind === 'galaxy' ? Math.max(2, a * ((d.minor ?? d.major ?? 1) / (d.major ?? 1))) : a
      g.globalAlpha = 0.55 * Math.min(1, Math.max(0, 2.2 - a / 140))
      if (g.globalAlpha < 0.03) continue
      g.beginPath()
      if (d.kind === 'galaxy') {
        // North on screen, from a point slightly nearer the pole.
        const n = project(skyDirection(d.ra, Math.min(89.99, d.dec + 0.02))) ?? p
        const north = Math.atan2(n.y - p.y, n.x - p.x)
        g.ellipse(p.x, p.y, a, b, north - d.pa * DEG, 0, TAU)
      } else g.arc(p.x, p.y, a, 0, TAU)
      if (d.kind === 'open') g.setLineDash([2.5, 2.5])
      g.stroke()
      g.setLineDash([])
      if (d.kind === 'globular') { g.beginPath(); g.moveTo(p.x - a, p.y); g.lineTo(p.x + a, p.y); g.moveTo(p.x, p.y - a); g.lineTo(p.x, p.y + a); g.stroke() }
    }
    g.globalAlpha = 1
  }

  /** Nearest star or deep-sky object to a point on screen. */
  pick(x: number, y: number, reach: number, o: Settings, project: (d: Vec3) => { x: number; y: number } | null): string | null {
    let best: string | null = null, score = Infinity
    const limit = this.sky.uniforms.limit.value
    const test = (id: string, dir: Vec3, weight: number, r: number) => {
      if (o.ground && dot(dir, this.frame.up) < 0) return
      const p = project(dir)
      if (!p) return
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < Math.max(reach, r) && d + weight < score) { best = id; score = d + weight }
    }
    if (o.stars) for (let i = 0; i < this.data.stars.length && this.data.stars[i].mag < limit; i++) test(this.data.stars[i].id, this.sky.dirs[i], this.data.stars[i].mag * 1.5, 0)
    if (o.deepSky) for (const d of this.data.deep) { if (d.rank > Math.max(limit + 2, 11)) break; const big = this.showcase.least(d.code); if (big || d.rank < Math.max(limit + 2, 7)) test(d.id, d.dir, big ? 0 : 6 + d.rank, Math.min(60, this.radiusOf(d))) }
    return best
  }
}

