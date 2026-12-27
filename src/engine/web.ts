import { AdditiveBlending, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NodeMaterial, type Texture, Vector3 } from 'three/webgpu'
import { CELLS, photos } from '../data/photos.ts'
import type { SkyData } from '../data/skydata.ts'
import { dataFile } from '../data/vault.ts'
import { OBLIQUITY, type Vec3 } from '../ephemeris/vec.ts'
import { glowUp } from './photoLayer.ts'
import { type N, t } from './shading.ts'

const ROW = 12
const C = Math.cos(OBLIQUITY), S = Math.sin(OBLIQUITY)

/** Galaxies by redshift, megaparsecs in scene axes, brightest first. See tools/build-galaxies.ts. */
export function unpackGalaxies(buf: ArrayBuffer) {
  const v = new DataView(buf), count = Math.floor(buf.byteLength / ROW)
  const at = new Float32Array(count * 3), mag = new Float32Array(count), ratio = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const o = i * ROW
    const ra = ((v.getUint16(o, true) | (v.getUint8(o + 2) << 16)) / 0xffffff) * 2 * Math.PI
    const dec = ((v.getUint16(o + 3, true) | (v.getUint8(o + 5) << 16)) / 0xffffff - 0.5) * Math.PI
    const d = v.getFloat32(o + 6, true), c = Math.cos(dec), y = c * Math.sin(ra), z = Math.sin(dec)
    at[i * 3] = d * c * Math.cos(ra); at[i * 3 + 1] = d * (z * C - y * S); at[i * 3 + 2] = -d * (y * C + z * S)
    mag[i] = -(v.getUint8(o + 10) / 18 + 14); ratio[i] = v.getUint8(o + 11) / 255
  }
  return { count, at, mag, ratio }
}

/**
 * The large-scale structure of the nearby universe: every galaxy of the 2MASS Redshift Survey at the distance
 * its redshift implies. Their places, brightness and outlines are measured. No survey has close pictures of all
 * of them, so each borrows the photograph of a nearby galaxy of similar outline.
 */
export class GalaxyWeb {
  readonly mesh: Mesh
  readonly uniforms = { eye: t.uniform(new Vector3()), pixel: t.uniform(0.001), gain: t.uniform(1) } as { eye: { value: Vector3 }; pixel: { value: number }; gain: { value: number } }

  static async load(data: SkyData, atlas: Texture): Promise<GalaxyWeb> { return new GalaxyWeb(unpackGalaxies(await dataFile<ArrayBuffer>('galaxies.bin', 'arrayBuffer')), data, atlas) }

  private constructor(g: ReturnType<typeof unpackGalaxies>, data: SkyData, atlas: Texture) {
    const book = photos() ?? {}
    // Clean pictures of single galaxies, sorted by how round they look.
    const models = data.deep.filter((d) => d.kind === 'galaxy' && book[d.code]?.survey && d.major && d.minor)
      .map((d) => ({ q: d.minor! / d.major!, p: book[d.code], early: /^(E|S0|cD)/.test(d.hubble ?? ''), pa: d.pa })).sort((a, b) => a.q - b.q)
    const at = new Float32Array(g.count * 4), look = new Float32Array(g.count * 4), tint = new Float32Array(g.count * 3)
    let seed = 11
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
    for (let i = 0; i < g.count; i++) {
      at.set(g.at.subarray(i * 3, i * 3 + 3), i * 4)
      // Larger galaxies shine more. The brightest of all are swollen ellipticals in the middle of clusters.
      at[i * 4 + 3] = Math.min(0.075, 0.021 * 10 ** (-0.17 * (g.mag[i] + 24)))
      const n = models.length
      if (n) {
        let lo = models.findIndex((m) => m.q >= g.ratio[i] - 0.06); if (lo < 0) lo = n - 1
        let hi = lo; while (hi < n - 1 && models[hi + 1].q <= g.ratio[i] + 0.06) hi++
        let m = models[lo + Math.floor(random() * (hi - lo + 1))]
        if (g.mag[i] < -25.6 && !m.early) m = models.slice(lo, hi + 1).find((x) => x.early) ?? m
        const top = Math.max(...m.p.mean, 1e-3)
        look[i * 4] = m.p.cell; tint.set(m.p.mean.map((x) => 0.35 + (0.65 * x) / top), i * 3)
      } else { look[i * 4] = -1; tint.set([1, 0.88, 0.74], i * 3) }
      look[i * 4 + 1] = random() * Math.PI * 2
      look[i * 4 + 2] = Math.min(2.2, Math.max(0.3, 10 ** (-0.16 * (g.mag[i] + 24))))
    }
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
    geometry.setIndex([0, 1, 2, 2, 1, 3])
    geometry.setAttribute('gxAt', new InstancedBufferAttribute(at, 4)); geometry.setAttribute('gxLook', new InstancedBufferAttribute(look, 4)); geometry.setAttribute('gxTint', new InstancedBufferAttribute(tint, 3))
    geometry.instanceCount = g.count
    const U = this.uniforms as N, A = t.attribute('gxAt', 'vec4'), L = t.attribute('gxLook', 'vec4'), T = t.attribute('gxTint', 'vec3')
    const rel = A.xyz.sub(U.eye), dist = t.max(rel.length(), 1e-7), view = rel.div(dist)
    const least = dist.mul(U.pixel).mul(1.5), r = t.max(A.w, least)
    const right = t.normalize(t.cross(view, t.vec3(0.013, 1, 0.021))), top = t.cross(right, view)
    const corner = t.positionGeometry.xy, cs = t.cos(L.y), sn = t.sin(L.y)
    const world = rel.add(right.mul(corner.x.mul(cs).sub(corner.y.mul(sn))).add(top.mul(corner.x.mul(sn).add(corner.y.mul(cs)))).mul(r))
    const m = new NodeMaterial()
    m.vertexNode = t.cameraProjectionMatrix.mul(t.modelViewMatrix.mul(t.vec4(world.mul(t.float(200_000).div(dist.add(r.mul(1.5)))), 1)))
    const q = t.varying(corner), cell = t.varying(L.x), rgb = t.varying(T)
    // A galaxy smaller than a pixel keeps a pixel's size and gives up light instead, but never quite all of it.
    const power = t.varying(L.z.mul(t.pow(t.min(A.w.div(least), 1), 0.95).mul(3.8)).mul(t.smoothstep(0.6, 3, dist.div(A.w))).mul(U.gain))
    const sharp = t.varying(t.smoothstep(2, 6, A.w.div(dist.mul(U.pixel))).mul(t.step(0, L.x)))
    const column = t.mod(cell.add(0.5), CELLS).floor(), row = cell.add(0.5).div(CELLS).floor()
    const picture = t.texture(atlas).sample(t.vec2(column.add(q.x.mul(0.5).add(0.5)), row.add(t.float(0.5).sub(q.y.mul(0.5)))).div(CELLS)).rgb
    const dot = rgb.mul(t.exp(q.dot(q).mul(-4)).mul(0.5))
    m.colorNode = t.vec4(t.mix(dot, glowUp(picture).mul(1.35), sharp).mul(power), 1)
    m.transparent = true; m.blending = AdditiveBlending; m.depthTest = false; m.depthWrite = false
    this.mesh = new Mesh(geometry, m)
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -146; this.mesh.visible = false
  }

  /** `eye` in parsecs, `ppr` device pixels per radian. */
  update(eye: Vec3, ppr: number, gain: number) {
    this.uniforms.eye.value.set(eye[0] / 1e6, eye[2] / 1e6, -eye[1] / 1e6)
    this.uniforms.pixel.value = 1 / ppr; this.uniforms.gain.value = gain
  }
}
