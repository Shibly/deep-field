import { AdditiveBlending, BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NodeMaterial, Vector3 } from 'three/webgpu'
import { type DeepSky, skyDirection } from '../data/skydata.ts'
import { DEG, type Vec3, add, cross, norm, scale } from '../ephemeris/vec.ts'
import { toThree } from './frame.ts'
import { type N, fbm, t } from './shading.ts'

/** Stands in for objects whose distance nobody has measured, so their direction and apparent size still come out right. */
const PLACEHOLDER_PC = 1000

const TINT: Record<DeepSky['kind'], [number, number, number]> = { galaxy: [0.86, 0.84, 0.95], group: [0.86, 0.84, 0.95], open: [0.72, 0.84, 1], globular: [1, 0.88, 0.68], nebula: [1, 0.46, 0.5], planetary: [0.42, 0.95, 0.85], remnant: [0.72, 0.62, 1] }

/** Dust lit by blue stars, though the catalogue does not class it so. */
const BLUE = new Set(['NGC 1432', 'NGC 1435'])

export interface GlowPlace { at: Vec3; radius: number }
/** Position from the Sun in parsecs along J2000 ecliptic axes, and true radius from the apparent size. */
export function placeOf(d: DeepSky): GlowPlace {
  const dist = d.distPc ?? PLACEHOLDER_PC
  return { at: scale(skyDirection(d.ra, d.dec), dist), radius: Math.max(((d.major ?? 1) / 2 / 60) * DEG * dist, 1e-6) }
}

/**
 * Soft light for every nebula, cluster and galaxy. Galaxies are discs whose tilt comes from their
 * apparent long and short axes, so they keep the right outline from Earth and turn as the viewer moves.
 * Which edge is nearer cannot be told from the outline and is chosen arbitrarily. Spiral arms are a
 * generic pattern, drawn only for galaxies classed as spirals.
 */
export class GlowField {
  readonly mesh: Mesh
  readonly uniforms = { eye: t.uniform(new Vector3()), gain: t.uniform(1), pixel: t.uniform(0.001), smallest: t.uniform(2.5) } as { eye: { value: Vector3 }; gain: { value: number }; pixel: { value: number }; smallest: { value: number } }

  constructor(list: DeepSky[], measuredOnly: boolean, order: number, depthTest = false) {
    const use = measuredOnly ? list.filter((d) => d.distPc) : list
    const n = use.length
    const at = new Float32Array(n * 4), u = new Float32Array(n * 4), w = new Float32Array(n * 3), tint = new Float32Array(n * 4)
    const v = new Vector3()
    use.forEach((d, i) => {
      const { at: p, radius } = placeOf(d)
      toThree(p, v).toArray(at, i * 4); at[i * 4 + 3] = radius
      const flat = d.kind === 'galaxy' && d.major && d.minor
      if (flat) {
        const pa = d.pa * DEG
        // On the sky: north and east, turned to the position angle.
        const out = skyDirection(d.ra, d.dec), pole = skyDirection(0, 90)
        const east = Math.abs(d.dec) > 89.9 ? skyDirection(d.ra + 90, 0) : norm(cross(pole, out)), north = cross(out, east)
        const long = add(scale(north, Math.cos(pa)), scale(east, Math.sin(pa))), across = cross(out, long)
        // A round thin disc seen at inclination i shows an axis ratio of cos i.
        const q = Math.max(0.12, Math.min(1, d.minor! / d.major!)), s = Math.sqrt(1 - q * q)
        toThree(long, v).toArray(u, i * 4); toThree(add(scale(across, q), scale(out, s)), v).toArray(w, i * 3); u[i * 4 + 3] = /^S/.test(d.hubble ?? 'S') && !/^S0/.test(d.hubble ?? '') ? 2 : 1
      }
      // Gas gets a cloudy texture; the number picks a different piece of noise for each object.
      if (d.kind === 'nebula' || d.kind === 'remnant') u[i * 4] = 1 + (i % 97)
      const c = d.kind === 'galaxy' && /^(E|S0|cD)/.test(d.hubble ?? '') ? [1, 0.86, 0.68] : d.type === 'RfN' || BLUE.has(d.code) ? [0.5, 0.68, 1] : TINT[d.kind]
      // Surface brightness decides how solid the patch looks.
      const area = Math.max(0.05, (d.major ?? 1) * (d.minor ?? d.major ?? 1)), sb = (d.mag ?? 10) + 2.5 * Math.log10(area)
      // An open cluster is its stars, which are drawn one by one, so it only gets a faint haze.
      tint.set([c[0], c[1], c[2], d.type === 'DrkN' ? 0 : Math.max(0.1, Math.min(1, 1.15 - (sb - 9) * 0.12)) * (d.kind === 'open' ? 0.05 : 1)], i * 4)
    })
    const g = new InstancedBufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
    g.setIndex([0, 1, 2, 2, 1, 3])
    g.setAttribute('glAt', new InstancedBufferAttribute(at, 4)); g.setAttribute('glU', new InstancedBufferAttribute(u, 4)); g.setAttribute('glW', new InstancedBufferAttribute(w, 3)); g.setAttribute('glTint', new InstancedBufferAttribute(tint, 4))
    g.instanceCount = n
    const U = this.uniforms as N
    const A = t.attribute('glAt', 'vec4'), X = t.attribute('glU', 'vec4'), Y = t.attribute('glW', 'vec3'), T = t.attribute('glTint', 'vec4')
    const corner = t.positionGeometry.xy
    const rel = A.xyz.sub(U.eye)
    const dist = t.max(rel.length(), 1e-9)
    // Never smaller than a few pixels; the light is thinned out to match.
    const least = dist.mul(U.pixel).mul(U.smallest)
    const r = t.max(A.w, least)
    const right = t.normalize(t.cross(rel.div(dist), t.vec3(0.013, 1, 0.021))), top = t.cross(right, rel.div(dist))
    const flat = X.w.greaterThan(0.5).and(A.w.greaterThan(least))
    const off = t.select(flat, X.xyz.mul(corner.x).add(Y.mul(corner.y)), right.mul(corner.x).add(top.mul(corner.y))).mul(r)
    // Everything is additive, so all of it can sit at one distance, behind the Solar System.
    const world = rel.add(off)
    const p = world.mul(t.float(200_000).div(dist.add(r.mul(1.5))))
    const m = new NodeMaterial()
    m.vertexNode = t.cameraProjectionMatrix.mul(t.modelViewMatrix.mul(t.vec4(p, 1)))
    const q = t.varying(corner), disc = t.varying(X.w), cloudy = t.varying(X.x), rgb = t.varying(T.xyz)
    // Light fades as the viewer enters a cloud, or it would whiten the whole screen.
    const inside = t.smoothstep(0.15, 1.2, dist.div(r))
    const power = t.varying(T.w.mul(inside).mul(t.min(1, t.pow(A.w.div(least), 0.6))).mul(U.gain))
    const d = q.length()
    const puff = fbm(t.vec3(q.mul(1.9), cloudy.mul(7.3)), 4)
    const soft = t.exp(d.mul(d).mul(-3.2)).mul(t.select(cloudy.greaterThan(0.5).and(disc.lessThan(0.5)), t.smoothstep(0.3, 0.78, puff).mul(1.9).add(0.12), t.float(1)))
    const wind = t.atan(q.y, q.x).add(t.log(t.max(d, 0.02)).mul(3.4)), arm = t.pow(t.cos(wind.mul(2)).mul(0.5).add(0.5), 1.7).add(t.pow(t.cos(wind.mul(4).add(1.3)).mul(0.5).add(0.5), 3).mul(0.35))
    const arms = t.select(disc.greaterThan(1.5), t.mix(t.float(1), arm.mul(1.5).add(0.32), t.smoothstep(0.1, 0.24, d)), t.float(1))
    const galaxy = t.exp(d.mul(-4.2)).mul(0.85).mul(arms).add(t.exp(d.mul(d).mul(-70)).mul(0.8))
    m.colorNode = t.vec4(rgb.mul(t.select(disc.greaterThan(0.5), galaxy, soft)).mul(t.smoothstep(1, 0.75, d)).mul(power), 1)
    m.transparent = true
    m.blending = AdditiveBlending
    m.depthTest = depthTest; m.depthWrite = false
    m.side = DoubleSide
    this.mesh = new Mesh(g, m)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
  }

  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as NodeMaterial).dispose() }
}
