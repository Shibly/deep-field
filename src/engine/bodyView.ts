import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BufferAttribute, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, Quaternion, RGBAFormat, RingGeometry, SphereGeometry, SRGBColorSpace, type Texture, Vector3 } from 'three/webgpu'
import type { Look } from '../data/types.ts'
import { type Vec3, dot, len, scale, sub } from '../ephemeris/vec.ts'
import { orientationQuaternion, toThree } from './frame.ts'
import { type AtmosphereMaterial, HULL, createAtmosphereMaterial } from './materials/atmosphere.ts'
import { type RingMaterial, createRingMaterial } from './materials/ring.ts'
import { CORONA_REACH, type SunMaterials, createSunMaterials } from './materials/sun.ts'
import { type SurfaceMap, type SurfaceMaterial, createSurfaceMaterial } from './materials/surface.ts'
import type { TextureStore } from './textures.ts'
import type { BodyState } from './world.ts'

const spheres = [24, 64, 128, 256].map((n) => new SphereGeometry(1, n, n / 2))
const RING = new RingGeometry(0.5, 1, 256, 1)
const PLANE = new PlaneGeometry(2, 2)

export interface ViewOptions {
  atmospheres: boolean
  clouds: boolean
  rings: boolean
  shadows: boolean
  fill: number
  heat: boolean
  /** 0 to 1 strength of a planet-wide dust storm on Mars. */
  storm: number
  /** Opacity of the ring sheet, lowered when flying among its particles. */
  ringFade: number
  /** Shows the ground of Venus without its clouds. */
  bare: boolean
  sphereDetail: number
}

/** Bands with real radii and opacities, drawn into a strip the ring shader can sample. */
function bandTexture(ring: NonNullable<Look['ring']>): Texture {
  const n = 4096
  const data = new Uint8Array(n * 4)
  for (const b of ring.bands ?? []) {
    const at = (r: number) => ((r - ring.inner) / (ring.outer - ring.inner)) * n
    for (let i = Math.max(0, Math.floor(at(b.inner))); i <= Math.min(n - 1, Math.floor(at(b.outer))); i++) {
      for (let c = 0; c < 3; c++) data[i * 4 + c] = b.color[c] * 255
      data[i * 4 + 3] = Math.max(data[i * 4 + 3], b.opacity * 255)
    }
  }
  const t = new DataTexture(data, n, 1, RGBAFormat)
  t.colorSpace = SRGBColorSpace
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/** A pair of joined ellipsoids, in units of the body's radii so the usual scaling applies. */
function pairGeometry(lobes: NonNullable<BodyState['body']['lobes']>, [a, b, c]: [number, number, number]) {
  return mergeGeometries(lobes.map((l) => {
    const g = spheres[2].clone(), p = g.attributes.position, n = g.attributes.normal
    const at = [l.at[0] / a, l.at[2] / c, -l.at[1] / b], r = [l.radii[0] / a, l.radii[2] / c, l.radii[1] / b]
    for (let i = 0; i < p.count; i++) {
      const d = [p.getX(i), p.getY(i), p.getZ(i)]
      p.setXYZ(i, at[0] + d[0] * r[0], at[1] + d[1] * r[1], at[2] + d[2] * r[2])
      v.set(d[0] / r[0], d[1] / r[1], d[2] / r[2]).normalize()
      n.setXYZ(i, v.x, v.y, v.z)
    }
    return g
  }))
}

const q = new Quaternion()
const v = new Vector3()

/** GPU objects for one body. Created on first sight, so distant catalogue entries cost nothing. */
export class BodyView {
  readonly group = new Group()
  readonly state: BodyState
  private readonly look: Look
  private readonly mesh: Mesh
  private readonly surface?: SurfaceMaterial
  private readonly sun?: SunMaterials
  private readonly corona?: Mesh
  private readonly air?: AtmosphereMaterial
  private readonly airMesh?: Mesh
  private readonly ring?: RingMaterial
  private readonly ringMesh?: Mesh
  private readonly levels = new Map<SurfaceMap, number>()
  private loaded = false
  private ground = false
  private readonly store: TextureStore
  /** Body radius on screen, in pixels, at the last update. */
  pixels = 0

  constructor(state: BodyState, store: TextureStore, airSteps: number) {
    this.state = state
    this.store = store
    const look = (this.look = state.body.look)
    this.group.name = state.body.id
    if (look.style === 'sun') {
      this.sun = createSunMaterials(store.blank)
      this.mesh = new Mesh(spheres[2], this.sun.surface)
      this.corona = new Mesh(PLANE, this.sun.corona)
      this.corona.renderOrder = 5
      this.group.add(this.corona)
    } else {
      this.surface = createSurfaceMaterial(look, store.blank, store.flat, store.clear, store.clearStrip)
      this.mesh = new Mesh(state.body.lobes ? pairGeometry(state.body.lobes, state.body.radii) : spheres[1], this.surface.material)
    }
    this.group.add(this.mesh)
    if (look.atmosphere) {
      this.air = createAtmosphereMaterial(look.atmosphere, airSteps)
      this.airMesh = new Mesh(spheres[2], this.air.outside)
      this.airMesh.renderOrder = 20
      this.group.add(this.airMesh)
    }
    if (look.ring) {
      this.ring = createRingMaterial(store.clearStrip)
      const g = RING.clone()
      // The unit ring lies in the XY plane of the geometry; the body's equator is XZ.
      g.rotateX(-Math.PI / 2)
      const inner = look.ring.inner / look.ring.outer
      const p = g.getAttribute('position') as BufferAttribute
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getZ(i)), want = r < 0.75 ? inner : 1.0008
        p.setXYZ(i, (p.getX(i) / r) * want, 0, (p.getZ(i) / r) * want)
      }
      this.ringMesh = new Mesh(g, this.ring.material)
      this.ringMesh.frustumCulled = false
      this.ringMesh.renderOrder = 10
      this.group.add(this.ringMesh)
      this.loadRing(look.ring)
    }
  }

  private loadRing(ring: NonNullable<Look['ring']>) {
    const apply = (t: Texture) => {
      if (this.ring) this.ring.map.value = t
      if (this.surface?.maps.ring) this.surface.maps.ring.value = t
    }
    if (ring.texture) this.store.strip(ring.texture).then(apply, () => undefined)
    else apply(bandTexture(ring))
  }

  /** What each slot showed before its first map. */
  private readonly plain = new Map<{ value: Texture }, Texture>()

  /** Asks for the map size this view deserves and swaps it in when it arrives. */
  private stream(now: number) {
    const wanted = Math.min(8192, this.pixels * 2 * Math.PI * 0.9)
    const use = (key: SurfaceMap | 'sun', name: string | undefined) => {
      if (!name) return
      const size = this.store.sizeFor(name, wanted)
      const slot = key === 'sun' ? this.sun!.map : this.surface!.maps[key]
      if (!slot) return
      const best = this.store.peek(name, size, now)
      const level = this.levels.get(key as SurfaceMap) ?? 0
      if (best && best.size !== level) {
        if (!this.plain.has(slot)) this.plain.set(slot, slot.value)
        slot.value = best.texture
        this.levels.set(key as SurfaceMap, best.size)
        if (key === 'texture' || key === 'sun') this.loaded = true
      }
      // The map this slot held has been freed to save memory.
      if (!best && level > 0) { slot.value = this.plain.get(slot)!; this.levels.delete(key as SurfaceMap) }
      if (this.pixels > 1.5 && (!best || best.size < size)) {
        // Show something quickly, then sharpen.
        if (!best) void this.store.request(name, this.store.sizeFor(name, Math.min(wanted, 2048)))
        else void this.store.request(name, size)
      }
    }
    if (this.sun) { use('sun', this.look.texture); return }
    use('texture', this.ground ? this.look.surface : this.look.texture)
    use('normal', this.look.normal)
    use('clouds', this.look.clouds)
    use('night', this.look.night)
    use('ocean', this.look.ocean)
  }

  get ready() { return this.loaded || !this.look.texture }

  update(cameraPos: Vec3, pixelsPerRadian: number, occluders: { list: Vec3[]; radius: number[]; sunAngle: number; sun: Vec3; bent: boolean }, o: ViewOptions, simSeconds: number, realSeconds: number, now: number) {
    const s = this.state
    const rel = sub(s.drawn, cameraPos)
    const distance = len(rel)
    this.pixels = (s.radius / Math.max(distance, s.radius * 1.0001)) * pixelsPerRadian
    const extent = this.look.ring && o.rings ? this.look.ring.outer / s.body.radii[0] : 1
    this.group.visible = this.pixels * extent > 0.35
    if (!this.group.visible) return
    toThree(rel, this.group.position)
    orientationQuaternion(s.orientation, q)
    const [a, b, c] = s.body.radii
    const k = s.radius / a
    this.mesh.quaternion.copy(q)
    this.mesh.scale.set(a * k, c * k, b * k)
    const level = this.pixels > 420 ? 3 : this.pixels > 90 ? 2 : this.pixels > 14 ? 1 : 0
    if (!s.body.lobes) this.mesh.geometry = spheres[Math.min(level, o.sphereDetail)]
    const ground = this.look.surface !== undefined && (o.bare || !o.atmospheres)
    if (ground !== this.ground) { this.ground = ground; this.levels.delete('texture') }
    this.stream(now)

    if (this.sun && this.corona) {
      const size = s.radius * CORONA_REACH
      this.corona.scale.setScalar(size)
      this.corona.lookAt(0, 0, 0)
      const u = this.sun.uniforms
      // Surface motion follows the simulation up to a day per second, then holds a steady churn.
      u.time.value = realSeconds
      return
    }
    const u = this.surface!.uniforms
    // Lighting uses the true Sun direction, which the scale modes never bend for planets.
    toThree(occluders.sun, u.sun.value).normalize()
    toThree(s.orientation.z, u.pole.value)
    u.radius.value = s.radius
    u.fill.value = o.fill
    u.shadows.value = o.shadows ? 1 : 0
    u.heat.value = o.heat && s.body.id === 'mercury' ? 1 : 0
    u.storm.value = o.storm; u.drift.value = realSeconds * 0.02
    u.sunAngle.value = occluders.sunAngle
    u.bent.value = occluders.bent ? 1 : 0
    u.occluderCount.value = o.shadows ? occluders.list.length : 0
    occluders.list.forEach((p, i) => { toThree(p, v); u.occluders.array[i].set(v.x, v.y, v.z, occluders.radius[i]) })
    if (this.look.clouds) {
      u.clouds.value = o.clouds ? 1 : 0
      // Clouds turn slightly faster than the ground, about one extra lap in 60 days.
      u.cloudShift.value = -((simSeconds / 86_400 / 60) % 1)
    }
    if (this.look.style === 'gas') u.flow.value = this.ground ? 0 : (realSeconds * 0.012) % 1

    if (this.ringMesh && this.ring && this.look.ring) {
      this.ringMesh.visible = o.rings
      const inner = this.look.ring.inner / a, outer = this.look.ring.outer / a
      this.ringMesh.scale.setScalar(outer * s.radius)
      this.ringMesh.quaternion.copy(q)
      const r = this.ring.uniforms
      r.sun.value.copy(u.sun.value); r.pole.value.copy(u.pole.value)
      r.range.value.set(inner, outer); r.radius.value = s.radius; r.polar.value = c / a
      r.fade.value = o.ringFade; r.shadows.value = o.shadows ? 1 : 0; r.fill.value = o.fill
      u.ringRange.value.set(inner, outer); u.ringOn.value = o.rings ? 1 : 0
    }

    if (this.airMesh && this.air && this.look.atmosphere) {
      const show = o.atmospheres && !this.ground && this.pixels > 12
      this.airMesh.visible = show
      if (show) {
        const top = (1 + this.look.atmosphere.height) * HULL
        this.airMesh.quaternion.copy(q)
        this.airMesh.scale.set(a * k * top, c * k * top, b * k * top)
        // Into the body's unit-sphere space, in double precision.
        const local = (w: Vec3, div: number): [number, number, number] => [dot(w, s.orientation.x) / (a * k * div), dot(w, s.orientation.z) / (c * k * div), -dot(w, s.orientation.y) / (b * k * div)]
        const eye = local(scale(rel, -1), 1)
        this.air.uniforms.eye.value.set(...eye)
        this.air.uniforms.sun.value.set(...local(occluders.sun, 1 / (a * k))).normalize()
        this.air.uniforms.strength.value = Math.min(1, (this.pixels - 12) / 20)
        this.air.uniforms.dust.value = this.look.dusty ? 1 + o.storm * 5 : 1
        this.airMesh.material = Math.hypot(...eye) < top ? this.air.inside : this.air.outside
      }
    }
  }

  setSunLook(brightness: number, activity: number) {
    if (!this.sun) return
    this.sun.uniforms.brightness.value = brightness
    this.sun.uniforms.activity.value = activity
  }

  dispose() {
    if (this.state.body.lobes) this.mesh.geometry.dispose()
    this.surface?.material.dispose()
    this.sun?.surface.dispose(); this.sun?.corona.dispose()
    this.air?.outside.dispose(); this.air?.inside.dispose()
    this.ring?.material.dispose(); this.ringMesh?.geometry.dispose()
    this.group.removeFromParent()
  }
}
