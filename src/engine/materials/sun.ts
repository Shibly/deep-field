import { AdditiveBlending, MeshBasicNodeMaterial, type Texture } from 'three/webgpu'
import { type N, fbm, noise3, t } from '../shading.ts'

export interface SunMaterials {
  surface: MeshBasicNodeMaterial
  corona: MeshBasicNodeMaterial
  map: { value: Texture }
  uniforms: { time: { value: number }; activity: { value: number }; brightness: { value: number } }
}

/** How far the corona billboard reaches, in solar radii. */
export const CORONA_REACH = 7

/**
 * The photosphere is procedural: cells sized and timed to look right, not a map of today's Sun.
 * Sunspots stay inside the two belts where they really form, 5 to 35 degrees from the equator.
 */
export function createSunMaterials(blank: Texture): SunMaterials {
  const u = { time: t.uniform(0), activity: t.uniform(1), brightness: t.uniform(1) } as N
  const map = t.texture(blank)

  const p = t.normalize(t.positionLocal).toVar()
  const view = t.normalize(t.positionWorld.negate())
  const mu = t.max(t.normalize(t.normalWorldGeometry).dot(view), 0).toVar()

  const drift = t.vec3(u.time.mul(0.03), u.time.mul(0.02), u.time.mul(-0.025))
  const warp = t.vec3(noise3(p.mul(9).add(drift)), noise3(p.mul(9).sub(drift)), noise3(p.mul(9).add(4))).sub(0.5).toVar()
  // Granulation fades into its average before the cells shrink below a pixel.
  const footprint = t.fwidth(p).length().toVar()
  const fine = t.smoothstep(0.02, 0.004, footprint)
  const cells = noise3(p.mul(95).add(warp.mul(3)).add(drift.mul(9))).mul(0.6).add(noise3(p.mul(210).add(warp.mul(5)).sub(drift.mul(14))).mul(0.4))
  const granules = t.mix(t.float(0.5), cells, fine)
  const large = fbm(p.mul(4.5).add(warp.mul(1.2)).add(drift.mul(0.6)), 4)
  const plage = map.sample(t.uv()).rgb.dot(t.vec3(0.4, 0.45, 0.15))

  // Active latitudes, broken into a handful of groups. Two scales of warp give spots ragged edges.
  const lat = p.y.abs().toVar()
  const belt = t.smoothstep(0.09, 0.2, lat).mul(t.smoothstep(0.58, 0.42, lat)).toVar()
  const ragged = p.add(warp.mul(0.03)).add(t.vec3(noise3(p.mul(46)), noise3(p.mul(46).add(7)), noise3(p.mul(46).add(3))).sub(0.5).mul(0.016)).toVar()
  const region = t.smoothstep(0.58, 0.74, noise3(ragged.mul(5.3).add(t.vec3(13.1, 2.7, 5.9)))).toVar()
  const spotField = noise3(ragged.mul(27).add(t.vec3(3.3, 8.1, 1.7))).mul(region).mul(belt).toVar()
  const active = u.activity.clamp(0, 1)
  const penumbra = t.smoothstep(0.6, 0.68, spotField).mul(active)
  const umbra = t.smoothstep(0.7, 0.76, spotField).mul(active)

  // Measured limb darkening: the edge is dimmer and redder because we see higher, cooler gas there.
  const limb = t.vec3(0.42, 0.32, 0.2).add(t.vec3(0.58, 0.68, 0.8).mul(t.pow(t.vec3(mu), t.vec3(0.55, 0.62, 0.75))))
  const heat = granules.sub(0.5).mul(0.8).add(large.sub(0.47).mul(0.9)).add(plage.sub(0.45).mul(0.75)).add(1).toVar()
  const base = t.mix(t.vec3(1, 0.27, 0.035), t.vec3(1, 0.6, 0.2), heat.sub(0.45).clamp(0, 1.25))
  let color: N = base.mul(heat).mul(limb).mul(1.2)
  color = color.mul(t.float(1).sub(penumbra.mul(0.62))).mul(t.float(1).sub(umbra.mul(0.8)))
  // Short-lived bright ribbons beside active regions.
  const flare = t.smoothstep(0.42, 0.5, spotField).mul(t.smoothstep(0.62, 0.52, spotField))
    .mul(t.pow(t.max(t.sin(u.time.mul(0.31).add(noise3(p.mul(2.1)).mul(30))), 0), 24)).mul(u.activity)
  color = color.add(t.vec3(1, 0.82, 0.6).mul(flare).mul(9))

  const surface = new MeshBasicNodeMaterial()
  surface.colorNode = t.vec4(color.mul(u.brightness), 1)

  // Corona and prominences, on a square facing the camera.
  const q = t.uv().sub(0.5).mul(2 * CORONA_REACH).toVar()
  const r = q.length().toVar()
  const d = q.div(t.max(r, 0.001)).toVar()
  const streams = fbm(t.vec3(d.mul(2.4), u.time.mul(0.012)), 4)
  const rays = noise3(t.vec3(d.mul(11), r.mul(0.22).sub(u.time.mul(0.02))))
  const h = t.max(r.sub(1), 0).toVar()
  const inner = t.exp(h.mul(-7)).mul(0.75)
  const outer = t.pow(t.max(r, 1), -3.4).mul(t.max(streams.mul(1.5).add(rays.mul(0.25)).sub(0.32), 0)).mul(0.55)
  const edge = t.smoothstep(CORONA_REACH, CORONA_REACH * 0.45, r)
  const halo = t.vec3(1, 0.78, 0.52).mul(inner).add(t.vec3(1, 0.88, 0.74).mul(outer)).mul(edge)

  // Prominences: arches of cooler gas rising from a few places along the limb.
  const sites = t.smoothstep(0.7, 0.86, noise3(t.vec3(d.mul(3.1), u.time.mul(0.006).add(8)))).toVar()
  const curl = fbm(t.vec3(q.mul(9), u.time.mul(0.05)), 4)
  const reach = sites.mul(0.17).mul(u.activity).add(0.0001).toVar()
  const loops = t.smoothstep(reach, reach.mul(0.25), h).mul(t.smoothstep(0.42, 0.62, curl)).mul(sites).mul(t.smoothstep(0, 0.006, h))
  const glow = halo.add(t.vec3(1, 0.26, 0.1).mul(loops).mul(2.4))
  const outside = t.smoothstep(0.985, 1.004, r)

  const corona = new MeshBasicNodeMaterial()
  corona.colorNode = t.vec4(glow.mul(outside).mul(u.brightness).mul(0.62), 1)
  corona.transparent = true
  corona.blending = AdditiveBlending
  corona.depthWrite = false
  return { surface, corona, map, uniforms: u }
}
