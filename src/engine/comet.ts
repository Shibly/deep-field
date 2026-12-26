import { AdditiveBlending, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Matrix4, Vector3 } from 'three/webgpu'
import { AU, type Vec3, add, cross, dot, len, norm, scale, sub } from '../ephemeris/vec.ts'
import { toThree } from './frame.ts'
import { type ScaleParams, drawnPosition, drawnRadius } from './scale.ts'
import { fbm, t } from './shading.ts'
import type { BodyState } from './world.ts'

const QUAD = new PlaneGeometry(1, 1, 48, 1).translate(0.5, 0, 0)
const DISC = new PlaneGeometry(2, 2)
const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), m = new Matrix4()

/**
 * Coma, dust tail and ion tail. Water ice starts to boil off near 3 au, so strength follows distance
 * from the Sun. Directions are real: the ion tail points away from the Sun and dust lags the motion.
 * Brightness and length are illustrative, since both vary from comet to comet and week to week.
 */
export class CometView {
  readonly group = new Group()
  private readonly strength = t.uniform(0)
  private readonly time = t.uniform(0)
  /** Dims the light as the viewer enters the coma, which is thin gas: from beside the nucleus the sky stays dark. */
  private readonly near = t.uniform(1)
  private readonly parts: { mesh: Mesh; dust: boolean }[] = []
  private readonly coma: Mesh

  constructor() {
    const glow = new MeshBasicNodeMaterial()
    const r = t.uv().sub(0.5).mul(2).length()
    glow.colorNode = t.vec4(t.vec3(0.55, 0.9, 0.86).mul(t.pow(t.max(r.oneMinus(), 0), 3.2)).mul(1.1).add(t.vec3(1, 0.95, 0.85).mul(t.exp(r.mul(-14))).mul(1.4)).mul(this.strength).mul(this.near), 1)
    this.coma = new Mesh(DISC, glow)
    this.group.add(this.coma)
    for (const dust of [true, false]) {
      const mat = new MeshBasicNodeMaterial()
      const u = t.uv().x, w = t.uv().y.sub(0.5).mul(2)
      // The dust tail opens out and bends back; the ion tail stays thin and streams.
      const spread = dust ? u.mul(0.85).add(0.06) : u.mul(0.42).add(0.035)
      const centre = dust ? u.mul(u).mul(-0.34) : t.float(0)
      const across = t.exp(w.sub(centre).div(spread).pow(2).mul(-3.4))
      const streaks = fbm(t.vec3(w.sub(centre).div(spread).mul(dust ? 2 : 5), u.mul(dust ? 1.5 : 3).sub(this.time.mul(dust ? 0.05 : 0.4)), dust ? 3 : 7), 4).mul(dust ? 0.5 : 0.95).add(dust ? 0.6 : 0.3)
      const along = t.pow(u.oneMinus(), dust ? 1.7 : 1.3).mul(t.smoothstep(0, 0.02, u)).div(spread.add(0.12)).mul(0.13)
      const color = dust ? t.vec3(1, 0.88, 0.7) : t.vec3(0.36, 0.62, 1)
      mat.colorNode = t.vec4(color.mul(across).mul(streaks).mul(along).mul(this.strength).mul(this.near).mul(dust ? 1.5 : 1.25), 1)
      const mesh = new Mesh(QUAD, mat)
      this.parts.push({ mesh, dust })
      this.group.add(mesh)
    }
    for (const c of this.group.children as Mesh[]) {
      const k = c.material as MeshBasicNodeMaterial
      k.transparent = true; k.depthWrite = false; k.blending = AdditiveBlending; k.side = DoubleSide
      c.frustumCulled = false; c.renderOrder = 6
    }
  }

  update(s: BodyState, params: ScaleParams, camera: Vec3, velocity: Vec3, seconds: number) {
    const au = len(s.pos) / AU
    const active = Math.min(1, Math.max(0, (4 - au) / 2.2)) ** 1.5
    this.group.visible = active > 0.002
    if (!this.group.visible) return
    this.strength.value = active
    this.time.value = seconds % 1000
    const rel = sub(s.drawn, camera)
    toThree(rel, this.coma.position)
    this.coma.lookAt(0, 0, 0)
    const reach = drawnRadius(params, 26_000 * active + 200)
    this.coma.scale.setScalar(reach)
    this.near.value = 0.016 + 0.984 * Math.min(1, len(rel) / (reach * 1.6)) ** 1.4
    const away = norm(s.pos)
    // The dust lags behind: opposite the motion across the Sun line.
    const side = norm(sub(velocity, scale(away, dot(velocity, away))))
    const length = 0.55 * AU * active
    for (const { mesh, dust } of this.parts) {
      const end = drawnPosition(params, add(s.pos, scale(away, length * (dust ? 0.75 : 1))))
      const L = len(sub(end, s.drawn))
      // The dust fan lies near the orbit plane; the ion tail always turns its face to the viewer.
      const face = norm(cross(away, rel))
      // Seen exactly edge-on a flat fan would vanish, so it keeps a little of the viewer's side too.
      const lean = dot(face, side) < 0 ? -1 : 1
      const y = dust ? norm(add(side, scale(face, lean * 0.8))) : face
      toThree(scale(away, L), X); toThree(scale(y, L * (dust ? 0.5 : 0.16)), Y); toThree(cross(away, y), Z)
      m.makeBasis(X, Y, Z)
      mesh.matrixAutoUpdate = false
      mesh.matrix.copy(m).setPosition(toThree(rel, new Vector3()))
    }
  }

  dispose() { this.group.removeFromParent(); for (const c of this.group.children as Mesh[]) (c.material as MeshBasicNodeMaterial).dispose() }
}
