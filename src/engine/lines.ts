import { AdditiveBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, DoubleSide, Mesh, NodeMaterial, Vector2 } from 'three/webgpu'
import { type N, t } from './shading.ts'

/** Lights lines and points additively, so they glow over space and never darken a surface. */
export interface BatchUniforms { viewport: { value: Vector2 }; near: { value: number }; far: { value: number }; opacity: { value: number } }

/** WebGL 2 without clip control falls back to logarithmic depth, which custom vertex stages must write themselves. */
export const logDepth = (viewZ: N, u: N): N =>
  t.log2(t.max(viewZ.negate().div(u.near), 1e-6).max(1)).div(t.log2(u.far.div(u.near)))

export function batchUniforms(): BatchUniforms {
  return { viewport: t.uniform(new Vector2(1, 1)), near: t.uniform(0.001), far: t.uniform(1000), opacity: t.uniform(1) }
}

/**
 * Screen-space ribbons for orbits, axes, grids and constellation figures. Segments are written relative
 * to the camera each frame in double precision, so lines pass exactly through the bodies they belong to.
 */
export class LineBatch {
  readonly mesh: Mesh
  readonly uniforms = batchUniforms()
  private readonly a: InstancedBufferAttribute
  private readonly b: InstancedBufferAttribute
  private readonly c: InstancedBufferAttribute
  private readonly geometry = new InstancedBufferGeometry()
  private n = 0
  readonly capacity: number

  constructor(capacity: number, options: { depthTest: boolean; logDepth: boolean; renderOrder: number }) {
    this.capacity = capacity
    const make = () => { const x = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4); x.setUsage(DynamicDrawUsage); return x }
    this.a = make(); this.b = make(); this.c = make()
    const g = this.geometry
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3))
    g.setIndex([0, 1, 2, 2, 1, 3])
    g.setAttribute('segA', this.a); g.setAttribute('segB', this.b); g.setAttribute('segC', this.c)
    g.instanceCount = 0

    const u = this.uniforms as N
    const A = t.attribute('segA', 'vec4'), B = t.attribute('segB', 'vec4'), C = t.attribute('segC', 'vec4')
    const corner = t.positionGeometry
    const seg = t.Fn(() => {
      const va = t.modelViewMatrix.mul(t.vec4(A.xyz, 1)).xyz.toVar()
      const vb = t.modelViewMatrix.mul(t.vec4(B.xyz, 1)).xyz.toVar()
      // Trim the part behind the camera, where projection folds over.
      const n = u.near.mul(1.01).negate().toVar()
      const cut = n.sub(va.z).div(t.select(vb.z.sub(va.z).abs().lessThan(1e-20), t.float(1e-20), vb.z.sub(va.z))).toVar()
      const hit = t.mix(va, vb, cut).toVar()
      const hidden = va.z.greaterThan(n).and(vb.z.greaterThan(n))
      const p = t.select(va.z.greaterThan(n), hit, va).toVar()
      const q = t.select(vb.z.greaterThan(n), hit, vb).toVar()
      const cp = t.cameraProjectionMatrix.mul(t.vec4(p, 1)).toVar()
      const cq = t.cameraProjectionMatrix.mul(t.vec4(q, 1)).toVar()
      const sp = cp.xy.div(cp.w).mul(u.viewport).toVar()
      const sq = cq.xy.div(cq.w).mul(u.viewport).toVar()
      const d = sq.sub(sp).toVar()
      const l = t.max(d.length(), 1e-4)
      const normal = t.vec2(d.y.negate(), d.x).div(l).toVar()
      const clip = t.mix(cp, cq, corner.y).toVar()
      // One extra pixel of width carries the antialiased edge.
      const off = normal.mul(corner.x).mul(C.w.add(1)).div(u.viewport)
      return t.select(hidden, t.vec4(0, 0, -2, 1), t.vec4(clip.xy.add(off.mul(clip.w)), clip.zw))
    })()
    const m = new NodeMaterial()
    m.vertexNode = seg
    const side = t.varying(corner.x), width = t.varying(C.w), alpha = t.varying(t.mix(A.w, B.w, corner.y)), rgb = t.varying(C.xyz)
    const edge = t.smoothstep(width.add(1), t.max(width.sub(0.5), 0), side.abs().mul(width.add(1)))
    m.colorNode = t.vec4(rgb.mul(alpha).mul(edge).mul(u.opacity), 1)
    if (options.logDepth && options.depthTest) {
      const z = t.varying(t.modelViewMatrix.mul(t.vec4(t.mix(A.xyz, B.xyz, corner.y), 1)).z)
      m.depthNode = logDepth(z, u)
    }
    m.transparent = true
    m.side = DoubleSide
    m.blending = AdditiveBlending
    m.depthWrite = false
    m.depthTest = options.depthTest
    this.mesh = new Mesh(g, m)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = options.renderOrder
  }

  begin() { this.n = 0 }

  /** `w` in CSS-independent device pixels; alphas are per end so trails can fade. */
  add(ax: number, ay: number, az: number, aAlpha: number, bx: number, by: number, bz: number, bAlpha: number, r: number, g: number, b: number, w: number) {
    if (this.n >= this.capacity) return
    const i = this.n++ * 4
    const A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array
    A[i] = ax; A[i + 1] = ay; A[i + 2] = az; A[i + 3] = aAlpha
    B[i] = bx; B[i + 1] = by; B[i + 2] = bz; B[i + 3] = bAlpha
    C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = w
  }

  end() {
    this.geometry.instanceCount = this.n
    this.mesh.visible = this.n > 0
    for (const x of [this.a, this.b, this.c]) {
      x.clearUpdateRanges()
      x.addUpdateRange(0, this.n * 4)
      x.needsUpdate = true
    }
  }

  get count() { return this.n }
  dispose() { this.geometry.dispose(); (this.mesh.material as NodeMaterial).dispose() }
}

/** How fast starlight falls off from its core. Telescopes measure 1.8 to 2.5. */
const STAR_FALL = 1.95
/** Reach and strength of a star that sends `flux` times the light of the faintest one shown, for a core of `core` pixels. */
export function starLight(flux: N, core: N, gain: N): { size: N; strength: N } {
  const strength = t.pow(flux, 0.62).mul(0.2).mul(gain).mul(t.smoothstep(1, 1.7, flux)).min(26)
  return { size: t.sqrt(t.pow(t.max(strength.div(0.004), 1), 1 / STAR_FALL).sub(1)).add(1).min(26).mul(core), strength }
}

/** Round points with a soft core, sized in pixels: stars, asteroids, ring particles. */
export class PointBatch {
  readonly mesh: Mesh
  readonly uniforms = batchUniforms()
  readonly geometry = new InstancedBufferGeometry()
  readonly place: InstancedBufferAttribute
  readonly tint: InstancedBufferAttribute
  /** Multiplies every point size, for the display's pixel ratio. */
  readonly sizeScale: { value: number } = t.uniform(1)

  /**
   * With `star`, points spread their light as a telescope does: a tight core of that radius in pixels and a wide,
   * faint halo, so brighter stars look larger without a hard edge.
   *
   * `place` holds xyz and size in pixels; `tint` holds linear rgb and strength.
   */
  constructor(count: number, options: { depthTest: boolean; logDepth: boolean; renderOrder: number; shape?: (u: N, size: N, tint: N, at: N) => { size: N; strength: N }; move?: (p: N) => N; star?: N }) {
    this.place = new InstancedBufferAttribute(new Float32Array(count * 4), 4)
    this.tint = new InstancedBufferAttribute(new Float32Array(count * 4), 4)
    const g = this.geometry
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
    g.setIndex([0, 1, 2, 2, 1, 3])
    g.setAttribute('ptPlace', this.place); g.setAttribute('ptTint', this.tint)
    g.instanceCount = count
    const u = this.uniforms as N
    const P = t.attribute('ptPlace', 'vec4'), T = t.attribute('ptTint', 'vec4')
    const at = options.move?.(P.xyz) ?? P.xyz
    const { size, strength } = options.shape?.(u, P.w, T, P.xyz) ?? { size: P.w.mul(this.sizeScale), strength: T.w.mul(t.step(0.001, P.w)) }
    const view = t.modelViewMatrix.mul(t.vec4(at, 1))
    const clip = t.cameraProjectionMatrix.mul(view)
    const m = new NodeMaterial()
    m.vertexNode = t.select(view.z.greaterThan(0).or(strength.lessThanEqual(0)), t.vec4(0, 0, -2, 1), t.vec4(clip.xy.add(t.positionGeometry.xy.mul(size).div(u.viewport).mul(clip.w)), clip.zw))
    const q = t.varying(t.positionGeometry.xy), rgb = t.varying(T.xyz.mul(strength))
    const r2 = q.dot(q)
    const spread = options.star ? t.pow(r2.mul(t.varying(size.div(options.star).pow(2))).add(1), -STAR_FALL) : t.exp(r2.mul(-4.5))
    m.colorNode = t.vec4(rgb.mul(spread.mul(t.smoothstep(1, options.star ? 0.25 : 0.7, r2))).mul(u.opacity), 1)
    if (options.logDepth && options.depthTest) m.depthNode = logDepth(t.varying(view.z), u)
    m.transparent = true
    m.blending = AdditiveBlending
    m.depthWrite = false
    m.depthTest = options.depthTest
    this.mesh = new Mesh(g, m)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = options.renderOrder
  }

  dispose() { this.geometry.dispose(); (this.mesh.material as NodeMaterial).dispose() }
}
