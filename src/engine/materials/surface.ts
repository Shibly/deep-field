import { Color, MeshBasicNodeMaterial, type Texture, Vector2, Vector3, Vector4 } from 'three/webgpu'
import type { Look } from '../../data/types.ts'
import { MAX_OCCLUDERS, type N, chapman, fbm, sunVisibility, t } from '../shading.ts'

export interface SurfaceUniforms {
  sun: { value: Vector3 }
  pole: { value: Vector3 }
  gain: { value: number }
  /** Even light added everywhere, for looking at the night side. */
  fill: { value: number }
  occluders: { array: Vector4[] }
  occluderCount: { value: number }
  sunAngle: { value: number }
  /** Sunlight bent into the shadow by the air of the body casting it, 0 or 1. */
  bent: { value: number }
  /** Drawn equatorial radius, scene units. */
  radius: { value: number }
  cloudShift: { value: number }
  clouds: { value: number }
  flow: { value: number }
  heat: { value: number }
  /** 0 clear to 1 planet-wide dust storm, with its drift. */
  storm: { value: number }
  drift: { value: number }
  ringRange: { value: Vector2 }
  ringOn: { value: number }
  shadows: { value: number }
  relief: { value: number }
}

export type SurfaceMap = 'texture' | 'normal' | 'clouds' | 'night' | 'ocean' | 'ring'

export interface SurfaceMaterial {
  material: MeshBasicNodeMaterial
  uniforms: SurfaceUniforms
  maps: Partial<Record<SurfaceMap, { value: Texture }>>
}

/** Hue of a plain body at one common brightness, so `gain` alone says how reflective it is. */
function ground(look: Look): [number, number, number] {
  // Red, green and blue sit near 630, 550 and 460 nm.
  const s = look.redness, c = new Color(look.tint ?? look.color)
  const [r, g, b] = s === undefined ? [c.r, c.g, c.b] : [1 + s * 0.8, 1, 1 - s * 0.9]
  const k = 0.2 / (0.2126 * r + 0.7152 * g + 0.0722 * b)
  return [r * k, g * k, b * k]
}

export function createSurfaceMaterial(look: Look, blank: Texture, flatNormal: Texture, clear: Texture, clearStrip: Texture): SurfaceMaterial {
  const u = {
    sun: t.uniform(new Vector3(1, 0, 0)), pole: t.uniform(new Vector3(0, 1, 0)), gain: t.uniform(look.gain ?? 1), fill: t.uniform(0),
    occluders: t.uniformArray(Array.from({ length: MAX_OCCLUDERS }, () => new Vector4())), occluderCount: t.uniform(0, 'int'), sunAngle: t.uniform(0.00465), bent: t.uniform(0),
    radius: t.uniform(1), cloudShift: t.uniform(0), clouds: t.uniform(1), flow: t.uniform(0), heat: t.uniform(0), storm: t.uniform(0), drift: t.uniform(0),
    ringRange: t.uniform(new Vector2(1, 2)), ringOn: t.uniform(0), shadows: t.uniform(1), relief: t.uniform(1),
  } as N

  // Every map, compressed or not, stores its north row first.
  const uv = t.vec2(t.uv().x, t.uv().y.oneMinus()).toVar()
  const maps: SurfaceMaterial['maps'] = {}
  const map = (key: SurfaceMap, fallback: Texture): N => {
    // Slots that start on the same texture object would be merged into one binding, so each gets a copy.
    const own = fallback.clone()
    own.needsUpdate = true
    const n = t.texture(own);
    (maps as N)[key] = n
    return n
  }

  const n = t.normalize(t.normalWorldGeometry).toVar()
  const view = t.normalize(t.positionWorld.negate()).toVar()
  const east = t.normalize(t.cross(u.pole, n)).toVar()
  const north = t.cross(n, east).toVar()
  // Surface point in units of the equatorial radius, world orientation.
  const p = t.modelWorldMatrix.mul(t.vec4(t.positionLocal, 0)).xyz.div(u.radius).toVar()

  let nm: N = n
  if (look.normal) {
    // Maps store slope times 4 so gentle terrain survives 8 bits.
    const s = map('normal', flatNormal).sample(uv).xyz.mul(2).sub(1).toVar()
    const k = u.relief.mul((look.normalStrength ?? 1) * 0.5)
    nm = t.normalize(n.add(east.mul(s.x).add(north.mul(s.y)).div(t.max(s.z, 0.05)).mul(k))).toVar()
  }

  const mu = t.max(n.dot(view), 0.001).toVar()
  const mu0g = n.dot(u.sun).toVar()
  // Terrain cannot be lit once the Sun is below the smooth horizon.
  const mu0 = t.max(nm.dot(u.sun), 0).mul(t.smoothstep(-0.02, 0.03, mu0g)).toVar()

  let visible: N = t.mix(t.float(1), sunVisibility(p, u.sun, u.sunAngle, u.occluders, u.occluderCount), u.shadows)
  if (look.ring) {
    const ring = map('ring', clearStrip)
    const k = p.dot(u.pole).negate().div(u.sun.dot(u.pole)).toVar()
    const r = p.add(u.sun.mul(k)).length()
    const x = r.sub(u.ringRange.x).div(u.ringRange.y.sub(u.ringRange.x)).toVar()
    const inside = k.greaterThan(0).and(x.greaterThan(0)).and(x.lessThan(1))
    // The gradient of x is undefined where the ray misses the ring plane, so pick the mip level explicitly.
    const a = ring.sample(t.vec2(x.clamp(0, 1), 0.5)).level(1).a
    visible = visible.mul(t.select(inside, t.float(1).sub(a.mul(0.92).mul(u.ringOn).mul(u.shadows)), 1))
  }

  let albedo: N
  if (look.style === 'gas') {
    // Two map samples half a phase apart drift along the local wind and cross-fade, so bands shear
    // and curl without ever smearing out. The drift is illustrative; the bulk rotation is real.
    const lat = t.uv().y.sub(0.5).mul(Math.PI)
    const wind = t.sin(lat.mul(24)).mul(t.cos(lat)).mul(0.006)
    const a = t.fract(u.flow), b = t.fract(u.flow.add(0.5))
    const tex = map('texture', blank)
    albedo = t.mix(
      tex.sample(uv.add(t.vec2(wind.mul(a.sub(0.5)), 0))).rgb,
      tex.sample(uv.add(t.vec2(wind.mul(b.sub(0.5)), 0))).rgb,
      a.sub(0.5).abs().mul(2),
    )
  } else albedo = look.texture ? map('texture', blank).sample(uv).rgb : t.vec3(...ground(look))
  albedo = albedo.mul(u.gain).toVar()
  if (look.dusty) {
    // Storm fronts spread and churn; only the tallest volcanoes would stay clear of a real one.
    const q = t.vec3(t.positionLocal).mul(2.6)
    const swirl = fbm(q.add(t.vec3(u.drift, u.drift.mul(0.3), 0)).add(fbm(q.mul(1.7), 3).mul(1.4)), 5).toVar()
    const cover = t.smoothstep(t.float(1.05).sub(u.storm.mul(1.1)), t.float(1.5).sub(u.storm.mul(1.1)), swirl.add(0.25)).mul(u.storm).toVar()
    albedo = t.mix(albedo, t.vec3(0.66, 0.42, 0.24).mul(swirl.mul(0.5).add(0.72)), cover.mul(0.94)).toVar()
  }

  let lit: N
  let extra: N = t.vec3(0)
  // Earth's air bends red light into its own shadow. The real glow is thousands of times dimmer than
  // moonlight; it is lifted here the way the eye and a long exposure do.
  let sunlight: N = t.vec3(visible).add(t.vec3(0.15, 0.042, 0.016).mul(u.bent).mul(t.pow(t.float(1).sub(visible), 6)))

  if (look.atmosphere) {
    const { rayleigh, mie, hr } = look.atmosphere
    const depth = t.vec3(...rayleigh.map((r, i) => r + mie[i] * 0.5))
    const mass = t.min(chapman(t.float(1 / hr), t.max(mu0g, -0.02)), 60)
    sunlight = sunlight.mul(t.exp(depth.mul(mass).negate()))
  }

  if (look.style === 'gas') {
    // Minnaert limb darkening, close to what Voyager and Cassini measured for thick cloud decks.
    lit = t.pow(mu0.add(0.0001), 0.95).mul(t.pow(mu, 0.18)).mul(t.smoothstep(-0.03, 0.06, mu0g))
  } else {
    // Airless regolith is flat at full phase (Lommel-Seeliger); mixed with Lambert for bright ice.
    const ls = mu0.mul(2).div(mu0.add(mu))
    lit = look.atmosphere ? t.mix(mu0, ls, 0.12) : t.mix(mu0, ls, 0.45)
  }

  if (look.ocean) {
    const sea = map('ocean', clear).sample(uv).r.toVar()
    albedo = t.mix(albedo, albedo.mul(t.vec3(0.55, 0.72, 0.9)), sea.mul(0.55)).toVar()
    // GGX sun glint on a wind-roughened sea.
    const h = t.normalize(view.add(u.sun))
    const a2 = 0.05
    const nh = t.max(n.dot(h), 0)
    const d = nh.mul(nh).mul(a2 - 1).add(1)
    const fresnel = t.float(0.02).add(t.pow(t.float(1).sub(t.max(h.dot(view), 0)), 5).mul(0.98))
    extra = extra.add(t.vec3(1, 0.95, 0.86).mul(sea).mul(t.float(a2 / Math.PI).div(d.mul(d))).mul(fresnel).mul(mu0).mul(2.2).mul(sunlight))
  }

  if (look.clouds) {
    const tex = map('clouds', clear)
    const at = t.vec2(uv.x.add(u.cloudShift), uv.y)
    const cover = t.pow(tex.sample(at).r, 0.8).mul(u.clouds).toVar()
    // Shadow falls on the ground on the side away from the Sun.
    const slant = t.vec2(u.sun.dot(east), u.sun.dot(north).negate()).mul(0.0009)
    const shade = tex.sample(at.add(slant)).r.mul(u.clouds)
    albedo = t.mix(albedo.mul(t.float(1).sub(shade.mul(0.45))), t.vec3(0.96), cover.mul(0.92)).toVar()
    lit = t.mix(lit, t.max(mu0g, 0).mul(1.02), cover)
    extra = extra.mul(t.float(1).sub(cover))
    if (look.night) {
      const lamps = map('night', clear).sample(uv).rgb
      const dark = t.smoothstep(0.02, -0.16, mu0g)
      extra = extra.add(t.pow(lamps, t.vec3(1.6)).mul(t.vec3(1, 0.78, 0.5)).mul(3.2).mul(dark).mul(t.float(1).sub(cover.mul(0.75))))
    }
  }

  let color: N = albedo.mul(lit).mul(sunlight).mul(1.75).add(extra).add(albedo.mul(u.fill).mul(t.float(0.35).add(mu.mul(0.65))))

  // Optional false-colour surface temperature for airless, slowly turning bodies.
  const kelvin = t.pow(t.max(mu0g, 0), 0.25)
  const hot = t.mix(t.vec3(0.03, 0.05, 0.16), t.mix(t.vec3(0.42, 0.05, 0.09), t.vec3(0.95, 0.55, 0.13), t.smoothstep(0.7, 1, kelvin)), t.smoothstep(0.1, 0.72, kelvin))
  color = t.mix(color, hot.mul(t.float(0.45).add(albedo.r.mul(0.9))), u.heat)

  const material = new MeshBasicNodeMaterial()
  material.colorNode = t.vec4(color, 1)
  return { material, uniforms: u as SurfaceUniforms, maps }
}
