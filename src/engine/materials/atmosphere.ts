import { BackSide, CustomBlending, FrontSide, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, Vector3 } from 'three/webgpu'
import type { AtmosphereLook } from '../../data/types.ts'
import { type N, chapman, t } from '../shading.ts'

/** The drawn hull sits just outside the top so its flat facets never cut into the air. */
export const HULL = 1.004

export interface AtmosphereMaterial {
  outside: MeshBasicNodeMaterial
  inside: MeshBasicNodeMaterial
  /** Camera and Sun in the body's own unit-sphere space, computed in double precision. */
  uniforms: { eye: { value: Vector3 }; sun: { value: Vector3 }; strength: { value: number }; dust: { value: number }; gain: { value: number }; ambient: { value: Vector3 } }
}

/**
 * Single scattering through an exponential atmosphere, integrated along the view ray. Sunlight's path
 * uses an analytic Chapman function, so one short loop gives blue limbs, red terminators and a
 * darkening shadow. Multiple scattering is not modelled; `ambient` can stand in for it where it matters,
 * as in twilight seen from the ground.
 */
export function createAtmosphereMaterial(a: AtmosphereLook, steps: number): AtmosphereMaterial {
  const u = { eye: t.uniform(new Vector3(0, 0, 3)), sun: t.uniform(new Vector3(1, 0, 0)), strength: t.uniform(1), dust: t.uniform(1), gain: t.uniform(1), ambient: t.uniform(new Vector3()) } as N
  const top = 1 + a.height
  const br = t.vec3(...a.rayleigh).div(a.hr)
  const bm = t.vec3(...a.mie).div(a.hm).mul(u.dust)

  const node = t.Fn(() => {
    const dir = t.normalize(t.positionLocal.mul(top * HULL).sub(u.eye)).toVar()
    // Measuring from the closest approach keeps the quadratic accurate when the camera is far away.
    const tc = u.eye.dot(dir).negate().toVar()
    const c = u.eye.add(dir.mul(tc)).toVar()
    const c2 = c.dot(c).toVar()
    const half = t.sqrt(t.max(t.float(top * top).sub(c2), 0)).toVar()
    const start = t.max(half.negate(), tc.negate()).toVar()
    const ground = c2.lessThan(1).and(tc.greaterThan(0))
    const end = t.select(ground, t.sqrt(t.max(t.float(1).sub(c2), 0)).negate(), half).toVar()
    const ds = t.max(end.sub(start), 0).div(steps).toVar()

    const cosA = dir.dot(u.sun).toVar()
    const phaseR = cosA.mul(cosA).add(1).mul(0.0596831)
    const g = a.g
    const phaseM = t.float((3 * (1 - g * g)) / (8 * Math.PI * (2 + g * g))).mul(cosA.mul(cosA).add(1)).div(t.pow(t.float(1 + g * g).sub(cosA.mul(2 * g)), 1.5))

    const depth = t.vec3(0).toVar()
    const sum = t.vec3(0).toVar()
    t.Loop({ start: 0, end: steps, type: 'int' }, ({ i }: N) => {
      const p = c.add(dir.mul(start.add(ds.mul(t.float(i).add(0.5))))).toVar()
      const r = p.length().toVar()
      const h = t.max(r.sub(1), 0)
      const dr = t.exp(h.div(a.hr).negate()).toVar()
      const dm = t.exp(h.div(a.hm).negate()).toVar()
      const local = br.mul(dr).add(bm.mul(dm)).toVar()
      const mu = p.dot(u.sun).div(r).toVar()
      const toSun = t.vec3(...a.rayleigh).mul(dr).mul(chapman(r.div(a.hr), mu)).add(t.vec3(...a.mie).mul(u.dust).mul(dm).mul(chapman(r.div(a.hm), mu)))
      const here = depth.add(local.mul(ds).mul(0.5))
      const light = t.exp(toSun.add(here).min(t.vec3(60)).negate())
      sum.addAssign(br.mul(dr).mul(phaseR).add(bm.mul(dm).mul(phaseM).mul(t.vec3(...(a.tint ?? [1, 1, 1])))).mul(light).mul(ds))
      depth.addAssign(local.mul(ds))
    })
    const through = t.exp(depth.negate())
    const alpha = t.float(1).sub(through.dot(t.vec3(0.3333)))
    return t.vec4(sum.mul(6.6 * (a.boost ?? 1)).mul(u.strength).mul(u.gain).add(u.ambient.mul(alpha).mul(t.mix(t.vec3(1), through, 0.75))), alpha.mul(u.strength))
  })()

  const make = (inside: boolean) => {
    const m = new MeshBasicNodeMaterial()
    m.colorNode = node
    m.transparent = true
    m.blending = CustomBlending
    m.blendSrc = OneFactor
    m.blendDst = OneMinusSrcAlphaFactor
    m.blendSrcAlpha = OneFactor
    m.blendDstAlpha = OneMinusSrcAlphaFactor
    m.depthWrite = false
    m.depthTest = !inside
    m.side = inside ? BackSide : FrontSide
    return m
  }
  return { outside: make(false), inside: make(true), uniforms: u }
}
