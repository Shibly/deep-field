import { BackSide, FileLoader, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Texture, Vector3 } from 'three/webgpu'
import { DEG, type Vec3, eqToEcl, fromRaDec, norm } from '../ephemeris/vec.ts'
import { orientationQuaternion, toThree } from './frame.ts'
import { PointBatch } from './lines.ts'
import { type N, t } from './shading.ts'

const BASE = import.meta.env.BASE_URL
/** Drawn first with no depth, so any radius inside the far plane works. */
export const SKY_RADIUS = 300_000

export interface Star { ra: number; dec: number; mag: number; bv: number; distPc: number; pmRa: number; pmDec: number; hip: number | null; name: string; bayer: string; flam: string; con: string; spect: string }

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

const v3 = new Vector3()

/** The celestial sphere: a survey map of the Milky Way with every catalogued star drawn over it. */
export class Sky {
  readonly milkyWay: Mesh
  readonly bright: PointBatch
  faint: PointBatch | null = null
  stars: Star[] = []
  readonly uniforms = { limit: t.uniform(6.5) as { value: number }, gain: t.uniform(1) as { value: number }, unit: t.uniform(1) as { value: number }, glow: t.uniform(0.35) as { value: number } }
  private readonly map: { value: Texture }
  private epoch = 2000
  private readonly logDepth: boolean

  private constructor(rows: Star[], blank: Texture, logDepth: boolean) {
    this.stars = rows
    this.logDepth = logDepth
    const map = t.texture(blank)
    this.map = map
    const m = new MeshBasicNodeMaterial()
    const c = map.sample(t.vec2(t.uv().x.oneMinus(), t.uv().y.oneMinus())).rgb
    // A little contrast keeps the empty sky black and lets the dust lanes read.
    m.colorNode = t.vec4(t.pow(t.max(c.sub(0.012), 0), t.vec3(1.45)).mul(this.uniforms.glow).mul(1.5), 1)
    m.side = BackSide
    m.depthTest = false
    m.depthWrite = false
    this.milkyWay = new Mesh(new SphereGeometry(SKY_RADIUS, 48, 24), m)
    this.milkyWay.frustumCulled = false
    this.milkyWay.renderOrder = -200
    orientationQuaternion({ x: eqToEcl([1, 0, 0]), y: eqToEcl([0, 1, 0]), z: eqToEcl([0, 0, 1]) }, this.milkyWay.quaternion)
    this.bright = this.batch(rows.length)
    rows.forEach((s, i) => {
      this.bright.tint.setXYZW(i, ...starColor(s.bv), 1)
    })
    this.placeStars(2000)
  }

  static async load(blank: Texture, logDepth: boolean): Promise<Sky> {
    const raw = JSON.parse((await new FileLoader().loadAsync(`${BASE}data/stars.json`)) as string) as { rows: (number | string | null)[][] }
    const rows = raw.rows.map((r) => ({ ra: r[0], dec: r[1], mag: r[2], bv: r[3] ?? 0.6, distPc: r[4], pmRa: r[5], pmDec: r[6], hip: r[7], name: r[8], bayer: r[9], flam: r[10], con: r[11], spect: r[12] }) as Star)
    return new Sky(rows, blank, logDepth)
  }

  private batch(count: number) {
    return new PointBatch(count, {
      depthTest: true, logDepth: this.logDepth, renderOrder: -150,
      // `size` carries the magnitude. Brighter stars grow slowly and strengthen fast, as on film.
      shape: (_u: N, mag: N) => {
        const flux = t.pow(t.float(10), t.float(this.uniforms.limit as N).sub(mag).mul(0.4)).toVar()
        const size = t.pow(flux, 0.17).mul(1.15).clamp(1.15, 7.5).mul(this.uniforms.unit)
        const strength = t.select(flux.lessThan(1), t.float(0), t.pow(flux, 0.42).mul(0.16).min(2.6)).mul(this.uniforms.gain)
        return { size, strength }
      },
    })
  }

  /** Moves stars along their proper motion. Matters over millennia, not years. */
  placeStars(year: number) {
    this.epoch = year
    const dt = year - 2000
    this.stars.forEach((s, i) => {
      const d = this.direction(s, dt)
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

  setMap(t: Texture) { this.map.value = t }

  async loadFaint(): Promise<PointBatch | null> {
    if (this.faint) return this.faint
    const buf = (await new FileLoader().setResponseType('arraybuffer').loadAsync(`${BASE}data/stars-faint.bin`)) as ArrayBuffer
    const view = new DataView(buf)
    const n = Math.floor(buf.byteLength / 12)
    const b = this.batch(n)
    for (let i = 0; i < n; i++) {
      const o = i * 12
      const ra = (view.getUint16(o, true) / 65535) * 2 * Math.PI, dec = (view.getInt16(o + 2, true) / 32767) * 90 * DEG
      toThree(eqToEcl(fromRaDec(ra, dec)), v3).multiplyScalar(SKY_RADIUS)
      b.place.setXYZW(i, v3.x, v3.y, v3.z, view.getInt16(o + 4, true) / 1000)
      b.tint.setXYZW(i, ...starColor(view.getInt16(o + 6, true) / 1000), 1)
    }
    this.faint = b
    return b
  }
}
