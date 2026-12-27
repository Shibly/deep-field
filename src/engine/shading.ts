/* Shared TSL building blocks. One source compiles to WGSL for WebGPU and GLSL for WebGL 2. */
import * as TSL from 'three/tsl'
import { Data3DTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three/webgpu'

// The published TSL types reject most valid operator chains, so shader code opts out of them here only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const t = TSL as any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = any

/** Longest list of bodies whose shadow can fall on one surface at once. */
export const MAX_OCCLUDERS = 4

/**
 * Share of the Sun's disc visible from a surface point, given spheres that may cover it.
 * `p`, occluder centres and radii are in units of the shadowed body's equatorial radius, using true
 * distances even when the scene is drawn enlarged, so eclipses happen when and where they really do.
 */
export const sunVisibility: N = t.Fn(([p, sun, sunAngle, occluders, count]: N[]) => {
  const light = t.float(1).toVar()
  t.Loop({ start: 0, end: MAX_OCCLUDERS, type: 'int' }, ({ i }: N) => {
    t.If(i.lessThan(count), () => {
      const o = occluders.element(i)
      const d = o.xyz.sub(p).toVar()
      const dist = d.length().toVar()
      const along = d.dot(sun)
      t.If(along.greaterThan(0), () => {
        const size = o.w.div(dist).toVar()
        // Sine of the separation: stable for the tiny angles involved, unlike acos.
        const sep = t.cross(d.div(dist), sun).length()
        const covered = t.float(1).sub(sep.sub(size.sub(sunAngle).abs()).div(size.add(sunAngle).sub(size.sub(sunAngle).abs()))).clamp(0, 1)
        const most = t.min(t.float(1), size.div(sunAngle).pow(2))
        light.mulAssign(t.float(1).sub(t.smoothstep(0, 1, covered).mul(most)))
      })
    })
  })
  return light
})

/** Smooth 3D value noise, 0 to 1. */
const hash3: N = t.Fn(([p]: N[]) => {
  const q = t.fract(p.mul(0.3183099).add(t.vec3(0.71, 0.113, 0.419))).mul(17).toVar()
  return t.fract(q.x.mul(q.y).mul(q.z).mul(q.x.add(q.y).add(q.z)))
})
export const noise3: N = t.Fn(([x]: N[]) => {
  const i = t.floor(x).toVar()
  const f = t.fract(x).toVar()
  const u = f.mul(f).mul(t.vec3(3).sub(f.mul(2))).toVar()
  const h = (a: number, b: number, c: number) => hash3(i.add(t.vec3(a, b, c)))
  return t.mix(
    t.mix(t.mix(h(0, 0, 0), h(1, 0, 0), u.x), t.mix(h(0, 1, 0), h(1, 1, 0), u.x), u.y),
    t.mix(t.mix(h(0, 0, 1), h(1, 0, 1), u.x), t.mix(h(0, 1, 1), h(1, 1, 1), u.x), u.y),
    u.z,
  )
})
const LATTICE = 32
let grid: Data3DTexture | null = null
/** The same kind of noise as `noise3` read from a small texture, for loops that need it many times a pixel. It repeats every 32 units. */
export const lattice = (x: N): N => {
  if (!grid) {
    const data = new Uint8Array(LATTICE ** 3)
    let seed = 20_051
    for (let i = 0; i < data.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; data[i] = seed >>> 24 }
    grid = new Data3DTexture(data, LATTICE, LATTICE, LATTICE)
    grid.format = RedFormat; grid.wrapS = grid.wrapT = grid.wrapR = RepeatWrapping; grid.minFilter = grid.magFilter = LinearFilter; grid.unpackAlignment = 1; grid.needsUpdate = true
  }
  return t.texture3D(grid, t.vec3(x).div(LATTICE)).level(0).r
}
export const fbm = (p: N, octaves: number): N => {
  let sum = t.float(0)
  let q = p
  let amp = 0.5
  for (let i = 0; i < octaves; i++) {
    sum = sum.add(noise3(q).mul(amp))
    q = q.mul(2.03).add(t.vec3(1.7, 9.2, 3.1))
    amp *= 0.5
  }
  return sum
}

/** Relative air mass along a ray at zenith cosine `mu` from a point `x` scale heights from the centre. */
export const chapman: N = t.Fn(([x, mu]: N[]) => {
  const c = t.sqrt(x.mul(Math.PI / 2)).toVar()
  const up = c.div(c.sub(1).mul(mu.abs()).add(1)).toVar()
  const s = t.sqrt(t.max(t.float(0), t.float(1).sub(mu.mul(mu)))).toVar()
  const down = c.mul(2).mul(t.exp(t.min(t.float(60), x.sub(x.mul(s))))).mul(t.sqrt(s)).sub(up)
  return t.select(mu.greaterThanEqual(0), up, down)
})
