import { BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Texture, Vector3 } from 'three/webgpu'
import { type Star, loadSkyData } from '../data/skydata.ts'
import { type PackedStars, brighterThan, colourIndex, loadStars } from '../data/starfile.ts'
import { DEG, type Vec3, eqToEcl, fromRaDec, norm } from '../ephemeris/vec.ts'
import { orientationQuaternion, toThree } from './frame.ts'
import { PointBatch, starLight } from './lines.ts'
import { type N, t } from './shading.ts'
import { SkyTiles } from './skyTiles.ts'

/** Drawn first with no depth, so any radius inside the far plane works. */
export const SKY_RADIUS = 300_000

/** Approximate linear colour of a star from its B-V index, through its effective temperature. */
export function starColor(bv: number): [number, number, number] {
  const b = Math.max(-0.35, Math.min(2, bv))
  // Ballesteros (2012), then a fit to the blackbody locus.
  const T = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62))
  const x = Math.max(1000, Math.min(20000, T)) / 100
  const r = x <= 66 ? 255 : 329.7 * (x - 60) ** -0.1332
  const g = x <= 66 ? 99.47 * Math.log(x) - 161.12 : 288.12 * (x - 60) ** -0.0755
  const bl = x >= 66 ? 255 : x <= 19 ? 0 : 138.52 * Math.log(x - 10) - 305.04
  const c = [r, g, bl].map((v) => (Math.max(0, Math.min(255, v)) / 255) ** 2.2)
  // The eye and cameras see star colour weakly; keep hue, lift the floor.
  const top = Math.max(...c)
  return c.map((v) => 0.25 + 0.75 * (v / top)) as [number, number, number]
}

const COLOURS = Array.from({ length: 256 }, (_, i) => starColor(colourIndex(i)))
/** Colour of a star from the byte the packed files hold. */
export const packedColor = (byte: number) => COLOURS[byte]

const v3 = new Vector3()

/** The celestial sphere: a survey map of the Milky Way with every catalogued star drawn over it. */
export class Sky {
  readonly milkyWay: Mesh
  readonly tiles: SkyTiles
  readonly bright: PointBatch
  /** Fainter stars in two steps, to magnitude 9 and 11. */
  faint: PointBatch | null = null
  deep: PointBatch | null = null
  stars: Star[] = []
  /** Direction of every bright star at the current epoch, in the order of `stars`. */
  dirs: Vec3[] = []
  readonly uniforms = { limit: t.uniform(6.5) as { value: number }, gain: t.uniform(1) as { value: number }, unit: t.uniform(1) as { value: number }, glow: t.uniform(0.35) as { value: number },
    /** Angle of one screen pixel, radians. */
    pixel: t.uniform(0.001) as { value: number } }
  private readonly map: { value: Texture }
  private epoch = 2000
  private readonly logDepth: boolean
  /** The faint stars, kept for the deep-space view. */
  readonly packed: Partial<Record<'faint' | 'deep', PackedStars>> = {}
  private readonly asked: Partial<Record<'faint' | 'deep', Promise<PointBatch | null>>> = {}

  private constructor(rows: Star[], blank: Texture, logDepth: boolean) {
    this.stars = rows
    this.logDepth = logDepth
    const map = t.texture(blank)
    this.map = map
    const m = new MeshBasicNodeMaterial()
    const at = t.vec2(t.uv().x.oneMinus(), t.uv().y.oneMinus())
    m.colorNode = t.vec4(this.haze(map, at, 0.45, this.texels), 1)
    m.side = BackSide
    m.depthTest = false
    m.depthWrite = false
    this.milkyWay = new Mesh(new SphereGeometry(SKY_RADIUS, 48, 24), m)
    this.milkyWay.frustumCulled = false
    this.milkyWay.renderOrder = -200
    orientationQuaternion({ x: eqToEcl([1, 0, 0]), y: eqToEcl([0, 1, 0]), z: eqToEcl([0, 0, 1]) }, this.milkyWay.quaternion)
    this.tiles = new SkyTiles(SKY_RADIUS, (tile, uv, texels) => this.haze(tile, uv, 0, texels))
    this.bright = this.batch(rows.length)
    rows.forEach((s, i) => {
      this.bright.tint.setXYZW(i, ...starColor(s.bv), 1)
    })
    this.placeStars(2000)
  }

  /**
   * Stored colour of the Milky Way to light. `texels` is the sharpness of the map in pixels per radian. `soften` holds back the grain of a coarse map. Seen closer than a map's own
   * sharpness its stars would show as blots, so there it gives way to a smooth glow under the stars of the catalogue.
   */
  private haze(map: N, uv: N, soften: number, texels: N): N {
    const c = map.sample(uv).rgb.toVar(), stretched = t.smoothstep(1.1, 0.3, t.float(texels).mul(this.uniforms.pixel))
    const blur = map.sample(uv).level(stretched.mul(2.2).add(1.6)).rgb
    const mixed = t.mix(c, blur, stretched.mul(0.75).max(soften)).toVar()
    // Undo the squeeze of tools/build-sky.ts, so bright star clouds keep their full range on an HDR screen.
    const light = mixed.div(t.max(t.float(1).sub(mixed.mul(0.6)), 0.3)).toVar()
    // Contrast keeps the empty sky black and lets the dust lanes read. A little more colour than the eye would see, like a photograph.
    const deep = t.pow(t.max(light.sub(0.01), 0), t.vec3(1.4)).toVar(), grey = t.dot(deep, t.vec3(0.3, 0.59, 0.11))
    return t.max(t.mix(t.vec3(grey), deep, 1.18), 0).mul(this.uniforms.glow).mul(2.3)
  }

  static async load(blank: Texture, logDepth: boolean): Promise<Sky> {
    return new Sky((await loadSkyData()).stars, blank, logDepth)
  }

  /** Points whose size and strength follow their magnitude, like the stars. */
  batch(count: number) {
    return new PointBatch(count, {
      depthTest: true, logDepth: this.logDepth, renderOrder: -150,
      // `size` carries the magnitude.
      shape: (_u: N, mag: N) => starLight(t.pow(t.float(10), t.float(this.uniforms.limit as N).sub(mag).mul(0.4)).toVar(), this.uniforms.unit, this.uniforms.gain),
      star: this.uniforms.unit,
    })
  }

  /** Moves stars along their proper motion. Matters over millennia, not years. */
  placeStars(year: number) {
    this.epoch = year
    const dt = year - 2000
    this.stars.forEach((s, i) => {
      const d = (this.dirs[i] = this.direction(s, dt))
      toThree(d, v3).multiplyScalar(SKY_RADIUS)
      this.bright.place.setXYZW(i, v3.x, v3.y, v3.z, s.mag)
    })
    this.bright.place.needsUpdate = true
  }

  direction(s: Star, dt = this.epoch - 2000): Vec3 {
    const ra = s.ra * DEG, dec = s.dec * DEG
    const u = fromRaDec(ra, dec)
    const k = (dt / 3_600_000) * DEG
    const e: Vec3 = [-Math.sin(ra), Math.cos(ra), 0], n: Vec3 = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)]
    return eqToEcl(norm([0, 1, 2].map((i) => u[i] + k * (s.pmRa * e[i] + s.pmDec * n[i])) as Vec3))
  }

  setYear(year: number) { if (Math.abs(year - this.epoch) > 20) this.placeStars(year) }

  /** Pixels of the whole-sky map per radian. */
  private readonly texels: { value: number } = t.uniform(2048 / (2 * Math.PI))
  setMap(t: Texture, size: number) { this.map.value = t; this.texels.value = size / (2 * Math.PI) }

  /** Adds the stars down to magnitude 9, or on to 11. Null when they could not be loaded; asking again tries again. */
  load(which: 'faint' | 'deep'): Promise<PointBatch | null> {
    return (this.asked[which] ??= loadStars(which).then((s) => {
      const b = this.batch(s.count)
      for (let i = 0; i < s.count; i++) {
        b.place.setXYZW(i, s.dirs[i * 3] * SKY_RADIUS, s.dirs[i * 3 + 1] * SKY_RADIUS, s.dirs[i * 3 + 2] * SKY_RADIUS, s.mag[i])
        b.tint.setXYZW(i, ...packedColor(s.colour[i]), 1)
      }
      this.packed[which] = s
      return (this[which] = b)
    }).catch(() => { delete this.asked[which]; return null }))
  }

  /** Draws only the packed stars bright enough to show, which are first in their list. */
  trim() {
    for (const k of ['faint', 'deep'] as const) { const b = this[k], s = this.packed[k]; if (b && s) { b.geometry.instanceCount = brighterThan(s.mag, this.uniforms.limit.value); if (!b.geometry.instanceCount) b.mesh.visible = false } }
  }
}
