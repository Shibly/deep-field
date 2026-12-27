import { type Mesh, Quaternion, type Texture, Vector3 } from 'three/webgpu'
import { type DeepSky, GALAXY_ID, type SkyData, deepName, skyDirection, starName } from '../data/skydata.ts'
import { DEG, TAU, type Vec3, add, cross, dot, len, norm, scale, sub, wrapPi } from '../ephemeris/vec.ts'
import type { Settings } from '../state/store.ts'
import { lookQuaternion } from './camera.ts'
import { toThree } from './frame.ts'
import { GlowField, placeOf } from './glow.ts'
import { type LineBatch, PointBatch, starLight } from './lines.ts'
import type { Mark } from './overlay.ts'
import { type Card, PhotoLayer, VolumeSlot, cardOf } from './photoLayer.ts'
import { type N, t } from './shading.ts'
import { Showcase } from './showcase.ts'
import { type Sky, packedColor, starColor } from './sky.ts'
import { GX, GY, GZ } from './skyTiles.ts'
import type { TextureStore } from './textures.ts'
import { GalaxyWeb } from './web.ts'

export const LY = 3.261564 // light-years in a parsec
/** The Sun's distance from the galactic centre and height above the plane, parsecs: GRAVITY 2019, Bennett & Bovy 2019. */
const SUN_R = 8178, SUN_Z = 20.8
const ID: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
const CLOSEST = 0.0016, FARTHEST = 1.2e9

/** The view stands on Earth's orbital plane near home and on the plane of the galaxy far away. */
function axesAt(reach: number) {
  const g = Math.min(1, Math.max(0, (Math.log10(reach) - 0.3) / 2.2)), b = g * g * (3 - 2 * g)
  const z = norm(add(scale(ID[2], 1 - b), scale(GZ, b))), x0 = add(scale(ID[0], 1 - b), scale(GX, b)), x = norm(sub(x0, scale(z, dot(x0, z))))
  return { x, y: cross(z, x), z }
}

/** Galactocentric x toward the far side, y along rotation, z north, to parsecs from the Sun in ecliptic axes. */
const fromGalaxy = (x: number, y: number, z: number): Vec3 => add(add(scale(GX, x + SUN_R), scale(GY, y)), scale(GZ, z - SUN_Z))
export const GALAXY_CENTRE = fromGalaxy(0, 0, 0)

/** Spiral arms as log spirals: bearing from the Sun-centre line and radius at a reference point, and pitch. After Reid et al. 2019, rounded. */
const ARMS: [beta: number, r: number, pitch: number, from: number, to: number][] = [[18, 4460, 9, -190, 60], [23, 4910, 14, -260, 80], [24, 6040, 14, -270, 90], [9, 8260, 11.4, -45, 40], [40, 8870, 10, -290, 110], [18, 12240, 9.4, -230, 70]]

/** Half the width of the map of our galaxy seen from above, parsecs, and where its middle lies from the galaxy's: see tools/build-sky.ts. */
const MAP_HALF = 20093, MAP_OFFSET = 201
/** The best known gatherings of galaxies: right ascension, declination, and megaparsecs from their redshift. */
const CLUSTERS: [name: string, ra: number, dec: number, mpc: number][] = [
  ['Virgo Cluster', 187.7, 12.4, 16.5], ['Fornax Cluster', 54.6, -35.5, 19], ['Centaurus Cluster', 192.2, -41.3, 52], ['Hydra Cluster', 159.2, -27.5, 58], ['Perseus Cluster', 49.9, 41.5, 75], ['Coma Cluster', 195, 28, 102], ['Hercules Cluster', 241.3, 17.7, 157], ['Shapley Supercluster', 202, -31.5, 210],
]

function seeded(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 } }

/** A cloud of light with the measured shape of our galaxy: bar, disc and arms. The single points are not real stars. */
function galaxyPoints(n: number) {
  const r = seeded(7), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r())
  const place = new Float32Array(n * 4), tint = new Float32Array(n * 4), v = new Vector3()
  for (let i = 0; i < n; i++) {
    const kind = r()
    let x = 0, y = 0, z = 0, size = 160, c: [number, number, number] = [1, 0.84, 0.62], power = 0.05
    if (kind < 0.2) { // Bar and bulge, the near end turned 28 degrees toward positive longitude
      const long = gauss() * 1900, a = 28 * DEG
      const w = gauss() * 620
      x = long * -Math.cos(a) - w * Math.sin(a); y = long * Math.sin(a) - w * Math.cos(a); z = gauss() * 380; size = 260; power = 0.034
    } else if (kind < 0.55) { // Smooth disc, scale length 2.6 kpc
      const R = Math.min(15500, -2600 * Math.log(1 - r() * 0.997) + -900 * Math.log(1 - r())), a = r() * TAU
      x = R * Math.cos(a); y = R * Math.sin(a); z = gauss() * (180 + R * 0.012); size = 330; c = [0.92, 0.84, 0.76]; power = 0.022
    } else { // Arms
      const [beta, r0, pitch, from, to] = ARMS[Math.floor(r() * ARMS.length)]
      const b = from + (to - from) * r()
      const R = r0 * Math.exp(-(b - beta) * DEG * Math.tan(pitch * DEG)) + gauss() * 260
      const a = Math.PI - b * DEG
      if (R > 15800 || R < 2900) { place[i * 4 + 3] = 0; continue }
      x = R * Math.cos(a) + gauss() * 120; y = R * Math.sin(a) + gauss() * 120; z = gauss() * 70
      const fresh = r()
      size = fresh < 0.1 ? 75 : 170; c = fresh < 0.1 ? [1, 0.42, 0.5] : [0.62, 0.77, 1]; power = (fresh < 0.1 ? 0.13 : 0.074) * Math.exp(-(R - 5000) / 7000)
    }
    toThree(fromGalaxy(x, y, z), v).toArray(place, i * 4)
    place[i * 4 + 3] = size * (0.6 + r() * 0.9)
    tint.set([...c, power], i * 4)
  }
  return { place, tint }
}

/**
 * Points of light over the map of our galaxy, thrown where the map is bright and in its colours, so the disc breaks
 * up into stars as the view closes in. They follow the map; none is a real star.
 */
async function galaxyDust(n: number, image: CanvasImageSource) {
  const S = 1024, canvas = new OffscreenCanvas(S, S), g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(image, 0, 0, S, S)
  const px = g.getImageData(0, 0, S, S).data, sum = new Float32Array(S * S)
  let total = 0
  for (let i = 0; i < S * S; i++) { const l = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 765; total += l < 0.05 ? 0 : l ** 1.7; sum[i] = total }
  const r = seeded(23), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r())
  const place = new Float32Array(n * 4), tint = new Float32Array(n * 4), v = new Vector3()
  let since = performance.now()
  for (let i = 0; i < n; i++) {
    // In small helpings, so the flight toward the galaxy stays smooth.
    if (i % 500 === 0 && performance.now() - since > 5) { await new Promise((next) => setTimeout(next)); since = performance.now() }
    const want = r() * total
    let lo = 0, hi = S * S - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m }
    const x = ((lo % S) + r()) / S, y = (Math.floor(lo / S) + r()) / S
    const gx = MAP_OFFSET + (1 - 2 * y) * MAP_HALF, gy = MAP_OFFSET - (2 * x - 1) * MAP_HALF, R = Math.hypot(gx, gy)
    toThree(fromGalaxy(gx, gy, gauss() * (90 + 620 * Math.exp(-((R / 1900) ** 2)))), v).toArray(place, i * 4)
    // Many faint ones and a few bright ones, as in any crowd of stars.
    const power = 0.05 * Math.min(14, (1 - r()) ** -0.62), warm = r()
    const c = [0, 1, 2].map((k) => (px[lo * 4 + k] / 255) ** 1.6), top = Math.max(...c, 0.02)
    place[i * 4 + 3] = power
    tint.set(c.map((k, j) => (0.35 + 0.65 * (k / top)) * (warm < 0.3 ? [0.75, 0.88, 1.15][j] : warm > 0.85 ? [1.15, 0.86, 0.6][j] : 1)), i * 4)
    tint[i * 4 + 3] = 1
  }
  return { place, tint }
}

/** Stars, nebulae and galaxies at their measured distances, from the edge of the Solar System out to the Virgo Cluster and beyond. */
export class DeepSpace {
  /** Viewer and pivot, parsecs from the Sun in ecliptic axes. */
  eye: Vec3 = [0, 0, 0]
  target: Vec3 = [0, 0, 0]
  tracked: string | null = 'sun'
  private yaw = 0.6
  private pitch = 0.4
  private zoomed = Math.log(40)
  private goal = { yaw: 0.6, pitch: 0.4, zoomed: Math.log(40) }
  private flight: { t: number; seconds: number; from: Vec3; to: Vec3; a: number; b: number; bump: number } | null = null
  private readonly u = { eye: t.uniform(new Vector3()), limit: t.uniform(7), unit: t.uniform(1), pixel: t.uniform(0.001), galaxy: t.uniform(0) } as Record<string, N>
  private readonly stars: PointBatch
  private readonly more = new Map<'faint' | 'deep', PointBatch>()
  private readonly galaxy: PointBatch
  private readonly glow: GlowField
  private readonly photos: PhotoLayer
  private readonly showcase: Showcase
  private dust: PointBatch | null = null
  private readonly dustCount: number
  /** Catalogued objects with a known distance, in order of brightness. */
  private readonly placed: { d: DeepSky; at: Vec3; radius: number }[]
  private readonly island: VolumeSlot
  private web: GalaxyWeb | null = null
  private readonly clusters = CLUSTERS.map(([name, ra, dec, mpc]) => ({ name, at: scale(skyDirection(ra, dec), mpc * 1e6) }))
  private readonly textures: TextureStore
  private readonly at: (Vec3 | null)[]
  private readonly abs: number[]
  private readonly data: SkyData
  private readonly sky: Sky
  private up: Vec3 = [0, 0, 1]
  private right: Vec3 = [1, 0, 0]

  constructor(data: SkyData, sky: Sky, textures: TextureStore, atlas: Texture | null, rich: boolean, steps: number) {
    this.data = data; this.sky = sky; this.textures = textures
    this.at = data.stars.map((s) => (s.distPc ? scale(skyDirection(s.ra, s.dec), s.distPc) : null))
    this.abs = data.stars.map((s) => (s.distPc ? s.mag - 5 * Math.log10(s.distPc) + 5 : 99))
    this.stars = this.starBatch(data.stars.length + 1)
    const v = new Vector3()
    data.stars.forEach((s, i) => { toThree(this.at[i] ?? [0, 0, 0], v); this.stars.place.setXYZW(i, v.x, v.y, v.z, this.abs[i]); this.stars.tint.setXYZW(i, ...starColor(s.bv), 1) })
    this.stars.place.setXYZW(data.stars.length, 0, 0, 0, 4.83); this.stars.tint.setXYZW(data.stars.length, ...starColor(0.65), 1)
    const n = rich ? 16_000 : 9_000, g = galaxyPoints(n)
    const u = this.u
    this.galaxy = new PointBatch(n, {
      depthTest: false, logDepth: false, renderOrder: -145,
      move: (p) => { const d = p.sub(u.eye); return d.div(t.max(d.length(), 1e-6)).mul(1000) },
      shape: (_x: N, size: N, tint: N, p: N) => {
        const d = t.max(p.sub(u.eye).length(), 1)
        const px = size.div(d).div(u.pixel).toVar()
        // Points beside the viewer would fill the view, so they thin out instead.
        const near = t.smoothstep(2, 9, d.div(t.max(size, 1)))
        return { size: px.clamp(1.2, 60), strength: tint.w.mul(rich ? 2.6 : 2.2).mul(near).mul(u.galaxy).mul(t.min(1, px.div(1.2).pow(1.3))).mul(t.step(0.5, size)) }
      },
    })
    this.galaxy.place.array.set(g.place); this.galaxy.tint.array.set(g.tint)
    this.glow = new GlowField(data.deep, true, -140, false, atlas)
    const cards = atlas ? data.deep.filter((x) => x.distPc).map(cardOf).filter((c): c is Card => c !== null) : []
    this.showcase = new Showcase(cards, this.glow)
    this.placed = data.deep.filter((d) => d.distPc).map((d) => ({ d, ...placeOf(d) }))
    this.dustCount = rich ? 150_000 : 50_000
    this.photos = new PhotoLayer(cards, textures, true, -139, false, steps, (code, k) => this.glow.dim(code, k))
    this.photos.least = this.showcase.leastDevice
    this.island = new VolumeSlot(textures.dark, -146, steps)
    this.island.u.thick.value = 0.011; this.island.u.bulge.value = 6.5; this.island.u.core.value = 60
    if (atlas) void GalaxyWeb.load(data, atlas).then((w) => { this.web = w }, () => undefined)
    this.loadFaint()
  }

  private starBatch(count: number) {
    const u = this.u
    return new PointBatch(count, {
      depthTest: false, logDepth: false, renderOrder: -150,
      move: (p) => { const d = p.sub(u.eye); return d.div(t.max(d.length(), 1e-9)).mul(1000) },
      shape: (_x: N, abs: N, _t: N, p: N) => {
        const d = t.max(p.sub(u.eye).length(), 1e-6)
        const mag = abs.add(t.log2(d).mul(5 / Math.log2(10))).sub(5)
        const flux = t.pow(t.float(10), u.limit.sub(mag).mul(0.4)).toVar()
        return starLight(flux, u.unit, t.float(1.2))
      },
      star: u.unit,
    })
  }

  /** Uses the fainter stars once the sky has them. */
  loadFaint() {
    for (const k of ['faint', 'deep'] as const) {
      const s = this.sky.packed[k]
      if (!s || this.more.has(k)) continue
      const b = this.starBatch(s.count)
      for (let i = 0; i < s.count; i++) {
        const d = s.dist[i]
        b.place.setXYZW(i, s.dirs[i * 3] * d, s.dirs[i * 3 + 1] * d, s.dirs[i * 3 + 2] * d, d ? s.mag[i] - 5 * Math.log10(d) + 5 : 99)
        b.tint.setXYZW(i, ...packedColor(s.colour[i]), 1)
      }
      this.more.set(k, b)
    }
  }

  get batches() { return [this.stars, ...(this.dust ? [this.dust] : [this.galaxy]), ...this.more.values()] }
  /** Still easing toward a new arrangement, so the picture has to be redrawn. */
  get busy() { return this.flying || this.showcase.busy }
  /** Layers join as their files arrive, so ask again each frame. */
  get meshes(): Mesh[] { return [...this.batches.map((b) => b.mesh), this.glow.mesh, this.island.mesh, ...this.photos.meshes, ...(this.web ? [this.web.mesh] : [])] }
  get distance() { return Math.exp(this.zoomed) }
  get fromSun() { return len(this.eye) }

  /** Where an object is, or null when its distance is unknown. */
  position(id: string): Vec3 | null {
    if (id === 'sun') return [0, 0, 0]
    if (id === GALAXY_ID) return GALAXY_CENTRE
    const i = this.data.stars.findIndex((s) => s.id === id)
    if (i >= 0) return this.at[i]
    const d = this.data.deepById.get(id)
    return d?.distPc ? placeOf(d).at : null
  }

  private distanceFor(id: string): number {
    if (id === GALAXY_ID) return 42_000
    const d = this.data.deepById.get(id)
    return d ? placeOf(d).radius * (d.kind === 'galaxy' ? 3.1 : 3.8) : id === 'sun' ? 12 : 1.2
  }

  start(yaw: number, pitch: number, distance: number) {
    this.flight = null
    this.target = [0, 0, 0]; this.tracked = 'sun'
    this.yaw = this.goal.yaw = yaw; this.pitch = this.goal.pitch = pitch; this.zoomed = this.goal.zoomed = Math.log(distance)
  }

  goTo(id: string, seconds = 3.4, distance?: number): boolean {
    const to = this.position(id)
    if (!to) return false
    const b = Math.log(distance ?? this.distanceFor(id)), gap = len(sub(to, this.target))
    // Rise far enough to see both ends of the journey, then come down.
    this.flight = { t: 0, seconds, from: this.target, to, a: this.zoomed, b, bump: Math.max(0, Math.log(Math.max(gap * 1.1, 1e-9)) - Math.max(this.zoomed, b)) }
    this.goal.zoomed = b
    this.tracked = id
    if (id.startsWith('dso:') && id !== GALAXY_ID) {
      // Arrive on the side that faces us, a little off to one side, so the shape matches the photographs.
      const { x, y, z } = axesAt(Math.max(Math.exp(b), len(to))), h = scale(norm(to), -1)
      const yaw = Math.atan2(dot(h, y), dot(h, x)) + 0.14
      this.goal.yaw = this.yaw + wrapPi(yaw - this.yaw); this.goal.pitch = Math.max(-1.35, Math.min(1.35, Math.asin(dot(h, z)) + 0.05))
    }
    return true
  }
  get flying() { return this.flight !== null }
  record() { const { yaw, pitch, zoomed } = this.goal; return { target: this.flight?.to ?? this.target, tracked: this.tracked ?? 'sun', yaw, pitch, distance: Math.exp(zoomed) } }
  restore(r: { target: Vec3; tracked: string; yaw: number; pitch: number; distance: number }) { this.start(r.yaw, r.pitch, r.distance); this.target = r.target; this.tracked = r.tracked }
  get pose() { return { yaw: this.goal.yaw, pitch: this.goal.pitch } }

  turn(dx: number, dy: number) { this.goal.yaw -= dx; this.goal.pitch = Math.max(-1.5, Math.min(1.5, this.goal.pitch + dy)) }
  zoom(amount: number) { if (this.flight && this.flight.t > 0.6) this.flight = null; if (!this.flight) this.goal.zoomed = Math.max(Math.log(CLOSEST), Math.min(Math.log(FARTHEST), this.goal.zoomed - amount * 1.4)) }

  aim(dt: number, still: boolean, out: Quaternion) {
    const k = 1 - Math.exp(-(still ? 60 : this.flight ? 2.2 : 8) * dt)
    this.yaw += wrapPi(this.goal.yaw - this.yaw) * k
    this.pitch += (this.goal.pitch - this.pitch) * k
    const f = this.flight
    if (f) {
      f.t = Math.min(1, f.t + dt / (still ? 0.01 : f.seconds))
      const s = f.t * f.t * f.t * (f.t * (6 * f.t - 15) + 10)
      // Most of the sideways travel happens while high up.
      const m = f.bump > 0 ? Math.min(1, Math.max(0, (s - 0.18) / 0.64)) : s, w = m * m * (3 - 2 * m)
      this.target = add(scale(f.from, 1 - w), scale(f.to, w))
      this.zoomed = f.a + (f.b - f.a) * s + f.bump * (4 * s * (1 - s)) ** 0.8
      if (f.t >= 1) this.flight = null
    } else this.zoomed += (this.goal.zoomed - this.zoomed) * k
    const { x, y, z } = axesAt(Math.max(this.distance, len(this.target)))
    const c = Math.cos(this.pitch)
    const h = add(add(scale(x, c * Math.cos(this.yaw)), scale(y, c * Math.sin(this.yaw))), scale(z, Math.sin(this.pitch)))
    this.up = z
    this.eye = add(this.target, scale(h, this.distance))
    this.right = norm(cross(scale(h, -1), z))
    lookQuaternion(scale(h, -1), z, out)
  }

  /** Everything that depends on where the viewer is. `forward` and `edge` describe the view: its middle and the cosine of its widest angle. */
  light(v: { ppr: number; ratio: number; unit: number; forward: Vec3; edge: number; now: number; dt: number; limit: number }, o: Settings) {
    const { ppr, unit } = v
    toThree(this.eye, this.u.eye.value)
    this.u.unit.value = unit; this.u.pixel.value = 1 / ppr
    const out = this.fromSun, ease = (from: number, over: number) => { const s = Math.min(1, Math.max(0, (Math.log10(Math.max(out, 1)) - from) / over)); return s * s * (3 - 2 * s) }
    const away = ease(2.5, 1.1), map = this.textures.peek('galaxy', 4096, v.now)
    if (away > 0 && (!map || map.size < 4096)) void this.textures.request('galaxy', map && v.limit >= 4096 ? 4096 : 2048)
    // The map carries the light of the disc. Points of light on top keep it from looking painted.
    this.u.galaxy.value = away
    if (map && away > 0 && !this.scattered) { this.scattered = true; void this.scatter(map.texture) }
    if (this.dust) {
      // Points crowded into a few pixels cost as much as a screen full of them and only merge into a blot.
      const px = (15_000 / Math.max(1, len(sub(GALAXY_CENTRE, this.eye)))) * ppr
      this.dust.geometry.instanceCount = Math.round(this.dustCount * Math.min(1, (px / 900) ** 2))
      this.dust.mesh.visible = away > 0 && px > 24
    }
    this.sky.uniforms.glow.value = 0.24 * (1 - away)
    const isle = this.island
    isle.mesh.visible = o.milkyWay && !!map && away > 0
    if (map && isle.mesh.visible) {
      if (isle.size !== map.size) { isle.map.value = map.texture; isle.size = map.size }
      isle.fade.value = away; isle.u.gain.value = 0.62
      const mid = add(GALAXY_CENTRE, add(scale(GX, MAP_OFFSET), scale(GY, MAP_OFFSET)))
      isle.set(sub(mid, this.eye), scale(GY, -MAP_HALF), scale(GX, MAP_HALF), GZ, 15_000, [0, 0], 1, 0.19, 1 / ppr, map.size)
    }
    toThree(this.eye, this.glow.uniforms.eye.value)
    this.glow.uniforms.pixel.value = 1 / ppr
    this.glow.uniforms.gain.value = 0.7; this.glow.uniforms.photo.value = this.photos.gain.value = 0.95
    this.glow.uniforms.big.value = 0.95; this.glow.uniforms.ratio.value = v.ratio
    this.glow.mesh.visible = o.deepSky
    this.showcase.update({ eye: this.eye, ppr, ratio: v.ratio, size: 1, most: 46, now: v.now, dt: v.dt }, o.deepSky && o.enlarge)
    this.photos.update({ eye: this.eye, forward: v.forward, edge: v.edge, ppr, now: v.now, dt: v.dt, limit: v.limit }, o.deepSky && o.photos)
    if (this.web) { const k = ease(4.9, 1.5); this.web.mesh.visible = o.galaxies && k > 0; this.web.update(this.eye, ppr, 0.6 * k) }
  }

  private scattered = false
  private async scatter(map: Texture) {
    const u = this.u, g = await galaxyDust(this.dustCount, map.image as ImageBitmap)
    this.dust = new PointBatch(this.dustCount, {
      depthTest: false, logDepth: false, renderOrder: -145,
      move: (p) => { const d = p.sub(u.eye); return d.div(t.max(d.length(), 1e-6)).mul(1000) },
      shape: (_x: N, power: N, _t: N, p: N) => {
        const d = t.max(p.sub(u.eye).length(), 1), lit = power.mul(t.pow(t.float(30_000).div(d), 1.1)).toVar()
        return { size: t.sqrt(lit).mul(1.5).clamp(0.9, 2.6).mul(u.unit), strength: t.min(lit, 1.6).mul(u.galaxy).mul(t.smoothstep(60, 600, d)) }
      },
    })
    this.dust.place.array.set(g.place); this.dust.tint.array.set(g.tint)
    this.galaxy.mesh.visible = false; this.galaxy.mesh.removeFromParent()
  }

  private scaled = 1
  /** Relative position shrunk to a comfortable size; perspective is unchanged by scaling about the eye. */
  private rel(p: Vec3): Vec3 { return scale(sub(p, this.eye), this.scaled) }

  drawLines(batch: LineBatch, ratio: number, o: Settings) {
    this.scaled = 100 / this.distance
    if (!o.rings3d) return
    const decade = Math.log10(this.fromSun * LY)
    const u = norm(cross(this.up, [0.3, 0.5, 0.1])), v = cross(this.up, u)
    for (let k = 0; k <= 9; k++) {
      const alpha = 0.34 * Math.max(0, 1 - Math.abs(decade - 0.25 - k) / 1.5)
      if (alpha < 0.02) continue
      const r = 10 ** k / LY
      let last = this.rel(scale(u, r))
      for (let i = 1; i <= 128; i++) {
        const a = (i / 128) * TAU, next = this.rel(add(scale(u, r * Math.cos(a)), scale(v, r * Math.sin(a))))
        batch.add(last[0], last[2], -last[1], alpha, next[0], next[2], -next[1], alpha, 0.33, 0.52, 0.64, 0.4 * ratio)
        last = next
      }
    }
  }

  marks(o: Settings, selected: string | null, project: (rel: Vec3) => { x: number; y: number } | null, ppr: number): Mark[] {
    const out: Mark[] = []
    const put = (id: string, text: string, p: Vec3, extra: Partial<Mark>) => {
      const q = project(this.rel(p))
      if (q) out.push({ id, text, x: q.x, y: q.y, r: 3, color: '#eceae4', priority: 0, alpha: 0.85, selected: id === selected, dot: false, size: 12, anchor: 'right', ...extra })
    }
    const far = this.fromSun
    put('sun', 'Sun', [0, 0, 0], { priority: 1e7, dot: far > 3 })
    if (far > 6000) put(GALAXY_ID, 'Milky Way', GALAXY_CENTRE, { priority: 1e6, anchor: 'below', r: Math.min(60, (3000 / Math.max(1, len(sub(this.eye, GALAXY_CENTRE)))) * ppr) })
    if (o.galaxies && o.deepSkyNames && far > 8e6) for (const c of this.clusters) {
      const gap = len(sub(c.at, this.eye)), alpha = 0.75 * Math.min(1, (far - 8e6) / 2e7) * Math.min(1, 1.2e9 / gap)
      put(`guide:${c.name}`, c.name, c.at, { priority: 200 - gap / 1e7, alpha, tint: 'ice', color: '#9cc7da', passive: true, anchor: 'center', size: 13, r: 0 })
    }
    if (o.starNames && far < 900) {
      let n = 0
      for (let i = 0; i < this.data.stars.length && n < 70; i++) {
        const p = this.at[i], s = this.data.stars[i]
        if (!p || !s.name) continue
        const m = this.abs[i] + 5 * Math.log10(Math.max(1e-6, len(sub(p, this.eye)))) - 5
        if (m < 2.2 || s.id === selected) { put(s.id, starName(s, this.data.con), p, { priority: 40 - m, alpha: Math.min(0.85, 0.35 + (2.4 - m) * 0.3) }); n++ }
      }
    }
    if (o.deepSkyNames && o.deepSky) for (const { d, at, radius } of this.placed) {
      const gap = Math.hypot(at[0] - this.eye[0], at[1] - this.eye[1], at[2] - this.eye[2]), px = (radius / gap) * ppr, big = this.showcase.least(d.code)
      if (!big && px < (d.name || d.messier ? 0 : 22)) continue
      const m = d.rank + 5 * Math.log10(gap / d.distPc!)
      if (!big && px < 5 && m > (d.kind === 'galaxy' ? 9.2 : 5.2)) continue
      put(d.id, deepName(d), at, { priority: 30 - m + Math.min(20, px / 10) + (big ? 6 : 0), tint: 'ice', dot: px < 3 && !big, r: Math.min(60, Math.max(4, px * 0.5, big * 0.62)), alpha: 0.8 })
    }
    if (selected && !out.some((m) => m.id === selected)) {
      const p = this.position(selected), s = this.data.star.get(selected), d = this.data.deepById.get(selected)
      if (p && (s || d)) put(selected, s ? starName(s, this.data.con) : deepName(d!), p, { priority: 1e9 })
    }
    if (o.rings3d) {
      const decade = Math.log10(far * LY)
      for (let k = 0; k <= 9; k++) {
        const alpha = Math.max(0, 1 - Math.abs(decade - 0.25 - k) / 1.4)
        if (alpha < 0.15) continue
        const q = project(this.rel(scale(this.right, 10 ** k / LY)))
        if (q) out.push({ id: `guide:ring${k}`, text: k === 9 ? '1 billion light-years' : k >= 6 ? `${10 ** (k - 6)} million light-years` : `${(10 ** k).toLocaleString('en')} light-year${k ? 's' : ''}`, x: q.x, y: q.y, r: 0, color: '#9cc7da', priority: 1e5, alpha: alpha * 0.75, selected: false, dot: false, passive: true, tint: 'ice', anchor: 'below', size: 12 })
      }
    }
    return out
  }

  pick(x: number, y: number, reach: number, project: (rel: Vec3) => { x: number; y: number } | null, ppr: number): string | null {
    let best: string | null = null, score = Infinity
    const test = (id: string, p: Vec3, weight: number, r: number) => { const q = project(this.rel(p)); if (!q) return; const d = Math.hypot(q.x - x, q.y - y); if (d < Math.max(reach, r) && d + weight < score) { best = id; score = d + weight } }
    test('sun', [0, 0, 0], -5, 0)
    for (let i = 0; i < this.at.length; i++) { const p = this.at[i]; if (!p) continue; const m = this.abs[i] + 5 * Math.log10(Math.max(1e-6, len(sub(p, this.eye)))) - 5; if (m < 6.5) test(this.data.stars[i].id, p, m * 1.5, 0) }
    for (const { d, at, radius } of this.placed) { const px = (radius / len(sub(at, this.eye))) * ppr, big = this.showcase.least(d.code); if (big || px > 1.2 || d.rank < 11) test(d.id, at, big ? 0 : 9, Math.min(60, Math.max(px * 0.5, big * 0.8))) }
    return best
  }
}
