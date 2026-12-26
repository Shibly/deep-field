import { DoubleSide, MeshBasicNodeMaterial, type Texture, Vector2, Vector3 } from 'three/webgpu'
import { type N, t } from '../shading.ts'

export interface RingMaterial {
  material: MeshBasicNodeMaterial
  map: { value: Texture }
  uniforms: { sun: { value: Vector3 }; pole: { value: Vector3 }; range: { value: Vector2 }; radius: { value: number }; polar: { value: number }; fade: { value: number }; shadows: { value: number }; fill: { value: number } }
}

/** `range` is inner and outer radius in planet equatorial radii; the map runs inner to outer. */
export function createRingMaterial(blank: Texture): RingMaterial {
  const u = {
    sun: t.uniform(new Vector3(1, 0, 0)), pole: t.uniform(new Vector3(0, 1, 0)), range: t.uniform(new Vector2(1, 2)), radius: t.uniform(1),
    polar: t.uniform(0.9), fade: t.uniform(1), shadows: t.uniform(1), fill: t.uniform(0),
  } as N
  const map = t.texture(blank)
  const p = t.modelWorldMatrix.mul(t.vec4(t.positionLocal, 0)).xyz.div(u.radius).toVar()
  const r = p.length().toVar()
  const x = r.sub(u.range.x).div(u.range.y.sub(u.range.x))
  const s = map.sample(t.vec2(x.clamp(0.001, 0.999), 0.5)).toVar()

  // The planet's shadow. Stretching space along the pole turns the oblate planet into a sphere.
  const squash = (v: N) => v.add(u.pole.mul(v.dot(u.pole)).mul(u.polar.oneMinus().div(u.polar)))
  const P = squash(p).toVar()
  const S = t.normalize(squash(u.sun)).toVar()
  const along = P.dot(S).toVar()
  const miss = P.sub(S.mul(along)).length()
  const dark = t.select(along.lessThan(0), t.smoothstep(1.004, 0.985, miss), t.float(0)).mul(u.shadows)

  const view = t.normalize(t.positionWorld.negate())
  const sunUp = u.sun.dot(u.pole)
  const lit = view.dot(u.pole).mul(sunUp).greaterThan(0)
  // Seen from the unlit side, thin rings glow with light passed through and dense ones go dark.
  const back = s.a.mul(t.float(1).sub(s.a)).mul(1.5).add(0.05)
  // Ice grains brighten toward opposition.
  const opposition = t.pow(t.max(view.dot(u.sun), 0), 24).mul(0.3).add(1)
  const grazing = t.smoothstep(0, 0.12, sunUp.abs()).mul(0.65).add(0.35)
  const light = t.select(lit, opposition, back).mul(grazing).mul(dark.oneMinus()).add(0.004).add(u.fill.mul(0.4))

  const material = new MeshBasicNodeMaterial()
  material.colorNode = t.vec4(s.rgb.mul(light).mul(1.45), s.a.mul(u.fade))
  material.transparent = true
  material.depthWrite = false
  material.side = DoubleSide
  return { material, map, uniforms: u }
}
