import { Color, Vector3 } from 'three/webgpu'
import type { SmallRow } from '../data/catalogue.ts'
import type { Vec3 } from '../ephemeris/vec.ts'
import { toThree } from './frame.ts'
import { PointBatch } from './lines.ts'
import { AU_UNITS, type ScaleParams } from './scale.ts'
import { t } from './shading.ts'

const COLORS: Record<string, string> = { comet: '#8fc4d4', tno: '#a596ab', neo: '#c98f6b', belt: '#a3927b', trojan: '#8d9b86' }
const group = (r: SmallRow) => (r.kind === 'comet' || r.class === 'HYA' ? 'comet' : r.class === 'TNO' || r.class === 'CEN' ? 'tno' : r.neo ? 'neo' : r.class === 'TJN' ? 'trojan' : 'belt')

/** Thousands of small bodies as points. A worker solves their orbits; the shader applies the scale mode. */
export class SmallCloud {
  readonly points: PointBatch
  private readonly worker: Worker
  private readonly rows: SmallRow[]
  private readonly eye: { value: Vector3 }
  private readonly power: { value: number }
  /** True heliocentric positions in au, ecliptic axes. */
  private positions: Float32Array<ArrayBuffer>
  private spare: Float32Array<ArrayBuffer> | null
  private asked = Number.NaN
  private readonly index = new Map<string, number>()
  ready = false

  constructor(rows: SmallRow[], logDepth: boolean) {
    this.rows = rows
    rows.forEach((r, i) => this.index.set(r.id, i))
    this.positions = new Float32Array(rows.length * 3)
    this.spare = new Float32Array(rows.length * 3)
    this.eye = t.uniform(new Vector3())
    this.power = t.uniform(1)
    this.points = new PointBatch(rows.length, {
      depthTest: true, logDepth, renderOrder: 1,
      move: (p) => { const r = t.max(p.length(), 1e-6); return p.div(r).mul(t.pow(r, this.power)).mul(AU_UNITS).sub(this.eye) },
    })
    const c = new Color()
    rows.forEach((r, i) => {
      const g = group(r)
      c.set(COLORS[g])
      // Brighter objects get a little more light, so the big ones stand out in the belt.
      const s = Math.min(1, Math.max(0.34, 1.05 - ((r.H ?? 13) - 4) * 0.055))
      this.points.tint.array.set([c.r, c.g, c.b, g === 'belt' ? s : Math.max(0.5, s)], i * 4)
      this.points.place.array[i * 4 + 3] = 1.7 + s * 0.8
    })
    this.points.mesh.visible = false
    const el = new Float64Array(rows.length * 6)
    rows.forEach((r, i) => { const x = r.elements; el.set([x.e, x.q, x.i, x.node, x.peri, x.tp], i * 6) })
    this.worker = new Worker(new URL('../workers/cloud.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (e: MessageEvent<{ buffer: Float32Array<ArrayBuffer> }>) => this.receive(e.data.buffer)
    this.worker.postMessage({ elements: el }, [el.buffer])
  }

  private receive(buffer: Float32Array<ArrayBuffer>) {
    this.spare = this.positions
    this.positions = buffer
    const a = this.points.place.array
    for (let i = 0, n = this.rows.length; i < n; i++) { a[i * 4] = buffer[i * 3]; a[i * 4 + 1] = buffer[i * 3 + 2]; a[i * 4 + 2] = -buffer[i * 3 + 1] }
    this.points.place.needsUpdate = true
    this.ready = true
  }

  update(ms: number, scale: ScaleParams, camera: Vec3, ratio: number, visible: boolean) {
    this.points.mesh.visible = visible && this.ready
    toThree(camera, this.eye.value)
    this.power.value = scale.distancePower
    this.points.uniforms.opacity.value = 1
    this.points.sizeScale.value = ratio
    // The fastest of these takes months to circle the Sun, so an hour is far below one pixel.
    if (visible && this.spare && !(Math.abs(ms - this.asked) < 3_600_000)) {
      const buffer = this.spare
      this.spare = null; this.asked = ms
      this.worker.postMessage({ ms, buffer }, [buffer.buffer])
    }
  }

  /** Objects drawn as full bodies leave the cloud, so they are not shown twice. */
  hide(id: string, hidden: boolean) {
    const i = this.index.get(id)
    if (i === undefined) return
    const a = this.points.place.array as Float32Array
    a[i * 4 + 3] = hidden ? 0 : 2.1
    this.points.place.needsUpdate = true
  }

  /** Nearest visible point to a screen position. `project` maps three.js scene coordinates to pixels. */
  pick(x: number, y: number, reach: number, project: (v: Vector3) => { x: number; y: number } | null): SmallRow | null {
    if (!this.points.mesh.visible) return null
    const v = new Vector3(), p = this.power.value, e = this.eye.value, a = this.points.place.array
    let best = reach, found: SmallRow | null = null
    for (let i = 0; i < this.rows.length; i++) {
      if (a[i * 4 + 3] === 0) continue
      v.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2])
      const r = v.length()
      v.multiplyScalar((r ** p * AU_UNITS) / r).sub(e)
      const s = project(v)
      if (!s) continue
      const d = Math.hypot(s.x - x, s.y - y)
      if (d < best) { best = d; found = this.rows[i] }
    }
    return found
  }

  dispose() { this.worker.terminate(); this.points.mesh.removeFromParent(); this.points.dispose() }
}
