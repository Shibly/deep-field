import { DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Body } from '../data/types.ts'
import { TAU, type Vec3, cross, norm, sub } from '../ephemeris/vec.ts'
import { iauOrientation, ROTATION } from '../ephemeris/rotation.ts'
import { toThree } from './frame.ts'
import { t } from './shading.ts'
import type { BodyState } from './world.ts'

export const RING_POINT = 'saturn-rings'
const RADIUS_KM = 105_000
const PIECE_M = 3

/** A piece of ice in Saturn's B ring that the camera can ride along with. */
export function ringPoint(): Body {
  const gm = ROTATION.saturn.gm!
  return {
    id: RING_POINT, name: 'Saturn’s rings', kind: 'moon', parent: 'saturn', minor: true, radii: [PIECE_M / 1000, PIECE_M / 1000, PIECE_M / 1000], spin: { kind: 'period', hours: 10 },
    motion: { kind: 'circle', km: RADIUS_KM, periodDays: (TAU * Math.sqrt(RADIUS_KM ** 3 / gm)) / 86_400, pole: iauOrientation('saturn', 2_461_000)!.z },
    look: { color: '#cfc4b0', style: 'rock', gain: 1.1 },
  }
}

const COUNT = 1700
const BOX = [150, 220, 16]
const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s3 = new Vector3(), axis = new Vector3()

/**
 * Ice from about 30 cm to 4 m across, with the many-small, few-large mix that radio occultations found.
 * Neighbours slide past at the true orbital shear. Exact positions are invented: no one has mapped them.
 */
export class RingField {
  readonly mesh: InstancedMesh
  private readonly seed: { x: number; y: number; z: number; r: number; spin: number; ax: Vector3; sx: number; sy: number }[]
  private readonly sun = t.uniform(new Vector3(1, 0, 0))
  private readonly planet = t.uniform(new Vector3(0, 0, 1))

  constructor() {
    const raw = new IcosahedronGeometry(1, 4)
    raw.deleteAttribute('normal'); raw.deleteAttribute('uv')
    const g = mergeVertices(raw, 1e-4)
    const a = g.getAttribute('position')
    // Lumps, shared by all pieces and disguised by stretching and turning each one.
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).normalize()
      const k = 1 + 0.13 * Math.sin(p.x * 5.1 + p.y * 3.3) + 0.1 * Math.sin(p.y * 7.7 - p.z * 4.1) + 0.07 * Math.sin(p.z * 11.3 + p.x * 6.7)
      a.setXYZ(i, p.x * k, p.y * k, p.z * k)
    }
    g.computeVertexNormals()
    const n = t.normalize(t.normalWorld)
    const light = t.max(n.dot(this.sun), 0).mul(1.5).add(t.max(n.dot(this.planet), 0).mul(0.09)).add(0.018)
    const mat = new MeshBasicNodeMaterial()
    mat.colorNode = t.vec4(t.vec3(0.9, 0.84, 0.75).mul(light), 1)
    this.mesh = new InstancedMesh(g, mat, COUNT)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.frustumCulled = false
    const rand = mulberry(11)
    this.seed = Array.from({ length: COUNT }, () => {
      const u = rand()
      return {
        x: (rand() - 0.5) * BOX[0], y: (rand() - 0.5) * BOX[1], z: (rand() + rand() + rand() - 1.5) * (BOX[2] / 1.5), r: Math.min(2.1, 0.15 * (1 - u) ** (-1 / 2)),
        spin: (rand() - 0.5) * 0.0009, ax: new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), sx: 0.7 + rand() * 0.6, sy: 0.7 + rand() * 0.6,
      }
    })
  }

  update(at: BodyState, camera: Vec3, ms: number, sun: Vec3) {
    const seconds = ms / 1000
    const omega = TAU / ((at.body.motion as { periodDays: number }).periodDays * 86_400)
    const out = norm(at.rel), up = (at.body.motion as { pole: Vec3 }).pole, along = cross(up, out)
    const unit = at.radius / PIECE_M
    const c = sub(at.drawn, camera)
    toThree(sun, this.sun.value).normalize()
    toThree([-out[0], -out[1], -out[2]], this.planet.value)
    this.seed.forEach((e, i) => {
      // Keplerian shear: ice farther out falls behind by 1.5 omega per unit of distance.
      let y = e.y - 1.5 * omega * e.x * (seconds % 1e6)
      y = ((((y + BOX[1] / 2) % BOX[1]) + BOX[1]) % BOX[1]) - BOX[1] / 2
      const clear = Math.hypot(e.x, y, e.z) < 6 ? 0 : 1
      const w: Vec3 = [0, 1, 2].map((k) => c[k] + (out[k] * e.x + along[k] * y + up[k] * e.z) * unit) as Vec3
      toThree(w, p)
      // Ice thins toward the edge of the patch instead of stopping at a wall.
      const edge = Math.min(1, (1 - Math.abs(y) / (BOX[1] / 2)) * 8, (1 - Math.abs(e.x) / (BOX[0] / 2)) * 8)
      const r = e.r * unit * clear * Math.max(0, edge)
      axis.copy(e.ax)
      m.compose(p, q.setFromAxisAngle(axis, i + (seconds % 1e6) * e.spin), s3.set(r * e.sx, r * e.sy, r))
      this.mesh.setMatrixAt(i, m)
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as MeshBasicNodeMaterial).dispose(); this.mesh.dispose() }
}

function mulberry(a: number) {
  return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
}
