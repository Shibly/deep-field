import { ACESFilmicToneMapping, Color, type Mesh, RenderPipeline, Scene, Vector3, WebGPURenderer } from 'three/webgpu'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { CORE_BODIES } from '../data/bodies.ts'
import type { Body } from '../data/types.ts'
import { AU, type Vec3, dot, len, norm, scale, sub } from '../ephemeris/vec.ts'
import { type AppState, type Quality, useStore } from '../state/store.ts'
import { BodyView, type ViewOptions } from './bodyView.ts'
import { CameraRig, type ViewPose } from './camera.ts'
import { Clock } from './clock.ts'
import { toThree } from './frame.ts'
import { Input } from './input.ts'
import { LineBatch, type PointBatch } from './lines.ts'
import { OrbitPath } from './orbits.ts'
import { type Mark, Overlay } from './overlay.ts'
import { FrameGovernor, TIERS, type Tier, guessTier } from './quality.ts'
import { SCALES, type ScaleMode, type ScaleParams, drawnDistance, drawnRadius, mixScale } from './scale.ts'
import { MAX_OCCLUDERS, type N, t } from './shading.ts'
import { Sky } from './sky.ts'
import { TextureStore } from './textures.ts'
import { type BodyState, World } from './world.ts'

const v = new Vector3()

export interface ScreenPoint { x: number; y: number; r: number; distance: number; visible: boolean }

/** Framing that flatters each body the first time it is visited, in radii. */
const FRAMING: Record<string, { distance: number; pitch: number }> = {
  sun: { distance: 5.5, pitch: 0.12 }, saturn: { distance: 6.2, pitch: 0.36 }, uranus: { distance: 5.4, pitch: 0.2 }, jupiter: { distance: 4.4, pitch: 0.1 }, earth: { distance: 3.9, pitch: 0.24 },
}

async function chooseBackend(force: string | null): Promise<{ webgl: boolean; reversed: boolean }> {
  if (!force?.startsWith('webgl')) {
    const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
    try { if (gpu && (await gpu.requestAdapter())) return { webgl: false, reversed: true } } catch { /* fall through to WebGL 2 */ }
  }
  const probe = document.createElement('canvas').getContext('webgl2')
  if (!probe) throw new Error('no-3d')
  const reversed = force !== 'webgl-log' && probe.getExtension('EXT_clip_control') !== null
  probe.getExtension('WEBGL_lose_context')?.loseContext()
  return { webgl: true, reversed }
}

export class Engine {
  readonly clock = new Clock(Date.now())
  readonly world = new World(CORE_BODIES)
  readonly rig = new CameraRig('sun')
  readonly overlay = new Overlay()
  readonly scene = new Scene()
  renderer!: WebGPURenderer
  textures!: TextureStore
  sky: Sky | null = null
  tier: Tier = TIERS.high
  width = 1
  height = 1
  hovered: string | null = null
  private pipeline!: RenderPipeline
  private bloomPass: N = null
  private lines!: LineBatch
  private readonly views = new Map<string, BodyView>()
  private readonly paths = new Map<string, OrbitPath>()
  private readonly governor = new FrameGovernor()
  private input!: Input
  private logDepth = false
  private last = 0
  private real = 0
  private lastPublish = 0
  private lastSweep = 0
  private morph: { from: ScaleParams; to: ScaleParams; t: number } | null = null
  scaleParams: ScaleParams
  private running = false
  /** Screen positions from the last frame, for picking and tests. */
  readonly screen = new Map<string, ScreenPoint>()
  private readonly host: HTMLElement
  private stop: (() => void)[] = []

  constructor(host: HTMLElement) {
    this.host = host
    this.scaleParams = SCALES[useStore.getState().scale]
  }

  async init() {
    const params = new URLSearchParams(location.search)
    const backend = await chooseBackend(params.get('renderer'))
    this.logDepth = !backend.reversed
    const renderer = (this.renderer = new WebGPURenderer({
      antialias: true, alpha: false, powerPreference: 'high-performance', forceWebGL: backend.webgl,
      reversedDepthBuffer: backend.reversed, logarithmicDepthBuffer: this.logDepth,
    }))
    await renderer.init()
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1
    renderer.setClearColor(new Color(0x000000), 1)
    renderer.onDeviceLost = () => { this.running = false; useStore.setState({ failure: 'The graphics device stopped responding.' }) }
    this.host.append(renderer.domElement, this.overlay.canvas)
    renderer.domElement.className = 'scene'
    this.textures = new TextureStore(renderer)
    this.lines = new LineBatch(24_000, { depthTest: true, logDepth: this.logDepth, renderOrder: 2 })
    this.scene.add(this.lines.mesh)
    this.rig.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

    const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true
    const q = useStore.getState().quality
    this.setQuality(q === 'auto' ? guessTier(webgpu) : q)
    useStore.setState({ renderer: webgpu ? 'WebGPU' : 'WebGL 2' })

    this.input = new Input(this, renderer.domElement)
    const watch = new ResizeObserver(() => this.resize())
    watch.observe(this.host)
    this.stop.push(() => watch.disconnect(), useStore.subscribe((s, p) => this.onState(s, p)))
    this.resize()

    this.world.update(this.clock.ms, this.scaleParams)
    this.overview(0)
    void this.loadSky()
    this.running = true
    this.last = performance.now()
    renderer.setAnimationLoop((now: number) => this.frame(now))
  }

  private async loadSky() {
    const sky = await Sky.load(this.textures.blank, this.logDepth).catch(() => null)
    if (!sky) return
    this.sky = sky
    this.scene.add(sky.bright.mesh)
    const small = await this.textures.request('milky-way', 2048)
    if (small) { sky.setMap(small); this.scene.add(sky.milkyWay) }
    if (this.tier.faintStars) { const f = await sky.loadFaint().catch(() => null); if (f) this.scene.add(f.mesh) }
    if (this.tier.maxTexture >= 4096) { const big = await this.textures.request('milky-way', 4096); if (big) sky.setMap(big) }
  }

  private onState(s: AppState, p: AppState) {
    if (s.scale !== p.scale) this.setScale(s.scale)
    if (s.quality !== p.quality) this.setQuality(s.quality === 'auto' ? guessTier(s.renderer === 'WebGPU') : s.quality)
    if (s.settings.bloom !== p.settings.bloom) this.buildPipeline()
    if (s.playing !== p.playing) this.clock.playing = s.playing
    if (s.rate !== p.rate) this.clock.rate = s.rate
  }

  setQuality(q: Quality) {
    this.tier = TIERS[q]
    this.governor.scale = 1
    this.textures.maxSize = this.tier.maxTexture
    for (const view of this.views.values()) view.dispose()
    this.views.clear()
    if (this.tier.faintStars && this.sky && !this.sky.faint) void this.sky.loadFaint().then((f) => { if (f) this.scene.add(f.mesh) }, () => undefined)
    useStore.setState({ activeQuality: q })
    this.buildPipeline()
    this.resize()
  }

  private buildPipeline() {
    this.pipeline?.dispose()
    this.bloomPass?.dispose?.()
    const pipeline = (this.pipeline = new RenderPipeline(this.renderer))
    const scenePass = t.pass(this.scene, this.rig.camera, { samples: this.tier.samples })
    let out: N = scenePass.getTextureNode('output')
    this.bloomPass = null
    if (this.tier.bloom && useStore.getState().settings.bloom) {
      this.bloomPass = bloom(out, 0.42, 0.72, 1.05)
      this.bloomPass.setResolutionScale(this.tier.bloomScale)
      out = out.add(this.bloomPass)
    }
    pipeline.outputNode = out
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight
    if (!w || !h) return
    this.width = w; this.height = h
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.tier.pixelRatio) * this.governor.scale)
    this.renderer.setSize(w, h)
    this.overlay.resize(w, h)
  }

  // Navigation -------------------------------------------------------------------------------------

  overview(seconds = 2.6) {
    const s = this.world.get('sun')
    const reach = drawnDistance(this.scaleParams, 30 * AU) * (this.width < this.height ? 2.5 : 1.55)
    this.rig.up = [0, 0, 1]
    this.rig.flyTo(this.world, { target: 'sun', yaw: this.rig.pose().yaw, pitch: 0.42, distance: reach / s.radius }, seconds)
    useStore.setState({ focus: 'sun', flying: false })
  }

  /** Goes to a body, arriving on its sunlit side with a little shadow showing. */
  focus(id: string, pose: Partial<ViewPose> = {}, seconds = 2.8) {
    const s = this.world.states.get(id)
    if (!s) return
    const f = FRAMING[id] ?? { distance: s.body.kind === 'moon' ? 4.6 : 4.2, pitch: 0.2 }
    const toSun = norm(scale(s.pos, -1))
    const yaw = id === 'sun' ? this.rig.pose().yaw : Math.atan2(toSun[1], toSun[0]) + 0.85
    const narrow = this.width < this.height ? 1.5 : 1
    this.rig.flyTo(this.world, { target: id, yaw, pitch: f.pitch, distance: f.distance * narrow, ...pose }, seconds)
    useStore.setState({ focus: id, flying: false })
  }

  select(id: string | null) { useStore.setState({ selected: id }) }

  setFlying(on: boolean) {
    if (on) this.rig.enterFly(this.world); else this.rig.leaveFly(this.world)
    useStore.setState({ flying: on })
  }

  addBodies(bodies: Body[]) {
    for (const b of bodies) this.world.add(b)
  }

  private setScale(mode: ScaleMode) { this.morph = { from: this.scaleParams, to: SCALES[mode], t: 0 } }

  /** Applies a step of the scale morph and keeps the subject the same size on screen. */
  private stepScale(dt: number) {
    const m = this.morph
    if (!m) return
    m.t = Math.min(1, m.t + dt / (this.rig.reducedMotion ? 0.01 : 1.8))
    const next = mixScale(m.from, m.to, m.t * m.t * (3 - 2 * m.t))
    const s = this.world.get(this.rig.target)
    const old = this.scaleParams
    const radius = drawnRadius(next, s.body.radii[0]) / drawnRadius(old, s.body.radii[0])
    const wide = this.rig.target === 'sun' && this.rig.distanceInRadii * s.radius > drawnDistance(old, 0.6 * AU)
    const extent = wide ? drawnDistance(next, 30 * AU) / drawnDistance(old, 30 * AU) : radius
    this.scaleParams = next
    this.rig.rescale(extent, radius)
    if (m.t === 1) { this.scaleParams = m.to; this.morph = null }
  }

  // Frame ------------------------------------------------------------------------------------------

  private frame(now: number) {
    if (!this.running) return
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000))
    if (this.governor.sample(now - this.last)) this.resize()
    this.last = now
    this.real += dt
    const state = useStore.getState()
    this.clock.tick(dt)
    this.stepScale(dt)
    this.world.update(this.clock.ms, this.scaleParams)
    this.input.update(dt)
    this.rig.update(this.world, dt, this.width, this.height)
    this.rig.setDepthRange(this.nearestSurface(), this.logDepth)
    this.project()
    this.updateBodies(state, now)
    this.updateSky(state)
    this.updateLines(state)
    this.pipeline.render()
    this.overlay.draw(this.marks(state), this.width, this.height, this.hovered)

    if (now - this.lastPublish > 100) {
      this.lastPublish = now
      if (state.nowMs !== this.clock.ms || state.playing !== this.clock.playing) useStore.setState({ nowMs: this.clock.ms, playing: this.clock.playing })
      if (!state.ready && this.views.size > 0 && this.textures.pendingCount === 0) useStore.setState({ ready: true })
    }
    if (now - this.lastSweep > 5000) { this.lastSweep = now; this.textures.sweep(now) }
  }

  /** Gap from the camera to the closest drawn surface, scene units. */
  nearestSurface(): number {
    let best = Infinity
    for (const s of this.world.list) {
      const ring = s.body.look.ring && useStore.getState().settings.rings ? 0.35 : 1
      best = Math.min(best, (len(sub(s.drawn, this.rig.position)) - s.radius) * ring)
    }
    return Math.max(best, 1e-9)
  }

  private get pixelsPerRadian() { return this.height / 2 / Math.tan((this.rig.camera.fov * Math.PI) / 360) }

  private project() {
    const cam = this.rig.camera
    const ppr = this.pixelsPerRadian
    for (const s of this.world.list) {
      const rel = sub(s.drawn, this.rig.position)
      const distance = len(rel)
      toThree(rel, v).applyMatrix4(cam.matrixWorldInverse)
      const front = v.z < 0
      const z = -v.z
      v.applyMatrix4(cam.projectionMatrix)
      const p = this.screen.get(s.body.id) ?? { x: 0, y: 0, r: 0, distance: 0, visible: false }
      p.x = (v.x * 0.5 + 0.5) * this.width; p.y = (0.5 - v.y * 0.5) * this.height
      p.r = (s.radius / Math.max(z, s.radius * 0.02)) * ppr
      p.distance = distance
      p.visible = front && p.x > -p.r && p.x < this.width + p.r && p.y > -p.r && p.y < this.height + p.r
      this.screen.set(s.body.id, p)
    }
  }

  /** Bodies that can cast a shadow on `s` now, from true geometry in units of its radius. */
  private occluders(s: BodyState) {
    const R = s.body.radii[0] * 1000
    const away = len(s.pos)
    const sun = scale(s.pos, -1 / Math.max(away, 1))
    const sunAngle = 695_700_000 / Math.max(away, 1)
    const found: { p: Vec3; r: number }[] = []
    const root = s.parent ?? s
    for (const o of this.world.list) {
      if (o === s || (o !== root && o.parent !== root)) continue
      const d = sub(o.pos, s.pos)
      const along = dot(d, sun)
      if (along <= 0) continue
      const off = Math.sqrt(Math.max(0, dot(d, d) - along * along))
      const r = o.body.radii[0] * 1000
      if (off < R + r + along * sunAngle) found.push({ p: scale(d, 1 / R), r: r / R })
    }
    found.sort((a, b) => b.r - a.r)
    if (found.length > MAX_OCCLUDERS) found.length = MAX_OCCLUDERS
    return { list: found.map((f) => f.p), radius: found.map((f) => f.r), sunAngle, sun }
  }

  private updateBodies(state: AppState, now: number) {
    const o = state.settings
    const options: ViewOptions = {
      atmospheres: o.atmospheres, clouds: o.clouds, rings: o.rings, shadows: o.shadows, fill: o.nightFill ? 0.32 : 0.0035, heat: false, dust: 1, sphereDetail: this.tier.sphereDetail,
    }
    const ppr = this.pixelsPerRadian * this.renderer.getPixelRatio()
    for (const s of this.world.list) {
      const p = this.screen.get(s.body.id)!
      let view = this.views.get(s.body.id)
      const big = p.r > 0.35 || (s.body.look.ring && p.r > 0.1)
      if (!view) {
        if (!p.visible || !big) continue
        view = new BodyView(s, this.textures, this.tier.airSteps)
        this.views.set(s.body.id, view)
        this.scene.add(view.group)
      }
      if (!big) { view.group.visible = false; continue }
      view.update(this.rig.position, ppr, this.occluders(s), options, this.clock.ms / 1000, this.real, now)
      // A distant Sun is a glare; up close, exposure drops until its surface can be read.
      if (s.body.kind === 'star') view.setSunLook(1.15 + 2.2 / (1 + (p.r / 45) ** 2), o.solarActivity ? 1 : 0)
    }
  }

  private updateSky(state: AppState) {
    const sky = this.sky
    if (!sky) return
    const o = state.settings
    const ratio = this.renderer.getPixelRatio()
    sky.milkyWay.visible = o.milkyWay
    sky.bright.mesh.visible = o.stars
    if (sky.faint) sky.faint.mesh.visible = o.stars && this.rig.camera.fov < 60
    sky.uniforms.unit.value = ratio
    sky.uniforms.limit.value = 6.6 + 2.2 * Math.log10(45 / this.rig.camera.fov)
    sky.uniforms.gain.value = 0.85
    sky.uniforms.glow.value = 0.2
    for (const b of [sky.bright, sky.faint]) if (b) this.batchFrame(b)
    sky.setYear(1970 + this.clock.ms / 31_556_952_000)
  }

  private batchFrame(b: PointBatch | LineBatch) {
    const ratio = this.renderer.getPixelRatio()
    b.uniforms.viewport.value.set((this.width * ratio) / 2, (this.height * ratio) / 2)
    b.uniforms.near.value = this.rig.camera.near
    b.uniforms.far.value = this.rig.camera.far
  }

  private updateLines(state: AppState) {
    const o = state.settings
    const batch = this.lines
    this.batchFrame(batch)
    batch.begin()
    const ratio = this.renderer.getPixelRatio()
    const focus = this.world.get(this.rig.target)
    const system = focus.parent ?? focus
    // Planet orbits recede while a planet fills the view.
    const close = system.body.kind === 'star' ? 0 : Math.min(1, (this.screen.get(system.body.id)?.r ?? 0) / (this.height * 0.12))
    for (const s of this.world.list) {
      const kind = s.body.kind
      if (kind === 'star') continue
      const isSelected = s.body.id === state.selected
      const on = kind === 'moon' ? o.moonOrbits : kind === 'planet' || kind === 'dwarf' ? o.planetOrbits : o.smallOrbits
      if (!on && !isSelected) continue
      let alpha = 0.62
      if (kind === 'moon') {
        // Moon paths appear as their system opens up.
        const parent = s.parent!
        const px = (len(sub(s.drawn, parent.drawn)) / Math.max(this.screen.get(parent.body.id)!.distance, 1e-12)) * this.pixelsPerRadian
        alpha = 0.5 * Math.min(1, Math.max(0, (px - (s.body.radii[0] > 180 ? 24 : 200)) / 60))
      } else alpha *= 1 - 0.72 * close
      if (isSelected) alpha = Math.max(alpha, 0.95)
      if (alpha < 0.02) continue
      let path = this.paths.get(s.body.id)
      if (!path) this.paths.set(s.body.id, (path = new OrbitPath(s)))
      path.refresh(this.clock.ms)
      v.set(1, 1, 1)
      const c = isSelected ? new Color('#f0b35b') : new Color(s.body.look.color).lerp(new Color('#cfd3d8'), 0.35)
      path.draw(batch, this.scaleParams, this.rig.position, [c.r, c.g, c.b], alpha, (isSelected ? 0.75 : 0.35) * ratio, this.tier.orbitStride)
    }
    batch.end()
  }

  private marks(state: AppState): Mark[] {
    const o = state.settings
    const out: Mark[] = []
    const discs = this.world.list.map((s) => ({ s, p: this.screen.get(s.body.id)! })).filter((d) => d.p.visible && d.p.r > 4)
    for (const s of this.world.list) {
      const p = this.screen.get(s.body.id)!
      if (!p.visible) continue
      const selected = s.body.id === state.selected
      const kind = s.body.kind
      let alpha = 1
      if (kind === 'moon' && !selected) {
        const parent = this.screen.get(s.parent!.body.id)!
        const px = Math.hypot(p.x - parent.x, p.y - parent.y)
        const reach = (len(sub(s.drawn, s.parent!.drawn)) / Math.max(parent.distance, 1e-12)) * this.pixelsPerRadian
        // Small moons wait until their system fills more of the view.
        const from = s.body.radii[0] > 180 ? 40 : 230
        alpha = Math.min(1, Math.max(0, (reach - from) / 50)) * (px < 14 ? 0 : 1)
      }
      if (alpha <= 0.02) continue
      // Hidden behind a nearer body.
      if (discs.some((d) => d.s !== s && d.p.distance < p.distance && Math.hypot(d.p.x - p.x, d.p.y - p.y) < d.p.r)) continue
      const named = kind === 'moon' ? o.moonNames : kind === 'asteroid' || kind === 'comet' || kind === 'probe' ? o.smallNames : o.planetNames
      const show = named || selected || this.hovered === s.body.id
      const fill = p.r > this.height * 0.3 && !selected
      out.push({
        id: s.body.id, text: show && !fill ? s.body.name : '', x: p.x, y: p.y, r: p.r, color: s.body.look.color, alpha, selected, dot: p.r < 1.6,
        priority: selected ? 1e9 : kind === 'star' ? 1e8 : (kind === 'moon' ? 0 : 1e6) + s.body.radii[0], size: kind === 'moon' ? 12 : 13,
      })
    }
    return out
  }

  /** The body under a point, with a generous reach for small targets. */
  pick(x: number, y: number, touch = false): string | null {
    let best: string | null = null, bestScore = Infinity
    const slack = touch ? 26 : 13
    for (const s of this.world.list) {
      const p = this.screen.get(s.body.id)
      if (!p?.visible) continue
      if (s.body.kind === 'moon' && p.r < 2) {
        const parent = this.screen.get(s.parent!.body.id)!
        if (Math.hypot(p.x - parent.x, p.y - parent.y) < Math.max(14, parent.r)) continue
      }
      const d = Math.hypot(p.x - x, p.y - y)
      if (d > Math.max(p.r, slack)) continue
      const score = d <= p.r ? p.distance * 1e-9 - 1 / (1 + p.distance) : d
      if (score < bestScore) { best = s.body.id; bestScore = score }
    }
    return best ?? this.overlay.hit(x, y)
  }

  get stats() { return { frameMs: this.governor.average, resolution: this.governor.scale, textureBytes: this.textures.bytes, views: this.views.size, lines: this.lines.count, meshes: (this.scene.children as Mesh[]).length } }

  dispose() {
    this.running = false
    this.stop.forEach((f) => f())
    this.input?.dispose()
    void this.renderer?.setAnimationLoop(null)
    for (const view of this.views.values()) view.dispose()
    this.pipeline?.dispose()
    this.renderer?.dispose()
    this.host.replaceChildren()
  }
}
