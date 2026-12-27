import { Color, HalfFloatType, type Mesh, NoToneMapping, Quaternion, RenderPipeline, Scene, type Texture, Vector3, WebGPURenderer } from 'three/webgpu'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { CORE_BODIES } from '../data/bodies.ts'
import { type Catalogue, loadCatalogue, minorMoonBody, probeBody, smallBody } from '../data/catalogue.ts'
import { FEATURES, type Feature, featuresOf } from '../data/features.ts'
import { loadPhotos } from '../data/photos.ts'
import type { Body } from '../data/types.ts'
import { GALAXY_ID, loadWholeSky, skyData, skyDirection } from '../data/skydata.ts'
import type { SkyEvent } from '../ephemeris/events.ts'
import { heliocentricPosition, relativePosition } from '../ephemeris/system.ts'
import { AU, DEG, type Vec3, add, dot, len, norm, scale, sub } from '../ephemeris/vec.ts'
import type { Shot } from '../data/tours.ts'
import { type AppState, type CameraRecord, type Mode, type Place, type Quality, type SavedView, useStore } from '../state/store.ts'
import { distance, km } from '../ui/format.ts'
import { BodyView, type ViewOptions } from './bodyView.ts'
import { CameraRig, type ViewPose } from './camera.ts'
import { Clock } from './clock.ts'
import { DeepSpace } from './deepSpace.ts'
import { SmallCloud } from './cloud.ts'
import { CometView } from './comet.ts'
import { RING_POINT, RingField, ringPoint } from './ringField.ts'
import { toThree } from './frame.ts'
import { drawFlare } from './flare.ts'
import { Input } from './input.ts'
import { LineBatch, type PointBatch } from './lines.ts'
import { OrbitPath } from './orbits.ts'
import { onScreenChange, screenIsHdr, setHdr, toScreen } from './output.ts'
import { Guides } from './guides.ts'
import { type Mark, Overlay } from './overlay.ts'
import { Planetarium, figureLines } from './planetarium.ts'
import { FrameGovernor, TIERS, type Tier, guessTier } from './quality.ts'
import { SCALES, type ScaleMode, type ScaleParams, drawnDistance, drawnRadius, mixScale } from './scale.ts'
import { MAX_OCCLUDERS, type N, t } from './shading.ts'
import { Sky } from './sky.ts'
import { TextureStore } from './textures.ts'
import { type BodyState, World, bodyOrientation } from './world.ts'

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
  /** One drawing pipeline with smoothed edges and one without, for deep space, where nothing has an edge. */
  private pipes: Partial<Record<'edges' | 'plain', { pipeline: RenderPipeline; pass: N; bloom: N }>> = {}
  private canHdr = false
  private atlas: Promise<Texture | null> | null = null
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
  catalogue: Catalogue | null = null
  private cloud: SmallCloud | null = null
  private readonly comets = new Map<string, CometView>()
  private ringField: RingField | null = null
  private storm = 0
  private fill = 0
  /** Planet whose little-known moons are loaded. */
  private minorsOf: string | null = null
  /** Bodies added because someone asked for them, oldest first. */
  private notable = new Set<string>()
  private guests: string[] = []
  private lastMs = 0
  private readonly guides = new Guides()
  planetarium: Planetarium | null = null
  deep: DeepSpace | null = null
  /** What is drawn now. The store's mode changes with it. */
  mode: Mode = 'solar'
  private home: ViewPose | null = null
  private figures: ReturnType<typeof figureLines> | null = null
  private journey = 0
  private snap: ((picture: string) => void) | null = null
  /** A slow turn while a tour rests on something, radians a second. A hand on the scene ends it. */
  drift = 0
  private flare = 0
  private waits: { until: number; done: () => void }[] = []
  /** Date at which a replay stops by itself. */
  private until: { ms: number; rate: number } | null = null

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
      // Sixteen bits a channel let the canvas hold light brighter than white. Only WebGPU can show it.
      ...(!backend.webgl && { outputType: HalfFloatType }),
    }))
    await renderer.init()
    // Light turns into screen colours in one place, at the end of the pipeline: see output.ts.
    renderer.toneMapping = NoToneMapping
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
    this.canHdr = webgpu
    this.applyHdr()
    this.stop.push(onScreenChange(() => this.applyHdr()))

    this.input = new Input(this, renderer.domElement)
    const watch = new ResizeObserver(() => this.resize())
    watch.observe(this.host)
    this.stop.push(() => watch.disconnect(), useStore.subscribe((s, p) => this.onState(s, p)))
    this.resize()

    this.world.update(this.clock.ms, this.scaleParams)
    this.overview(0)
    this.lastMs = this.clock.ms
    void this.loadSky()
    void this.loadSmall()
    this.textures.onProgress = () => this.wake()
    // Anything the viewer does, and any change that is not the clock's own report, brings back full speed.
    const nudge = () => this.wake(), on = { capture: true, passive: true } as const
    for (const e of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'touchmove']) { window.addEventListener(e, nudge, on); this.stop.push(() => window.removeEventListener(e, nudge, on)) }
    this.stop.push(useStore.subscribe((s, p) => { for (const k in s) if (s[k as keyof AppState] !== p[k as keyof AppState] && k !== 'nowMs' && k !== 'aim' && k !== 'fromSun') { this.wake(2600); return } }))
    this.running = true
    this.last = performance.now()
    renderer.setAnimationLoop((now: number) => this.frame(now))
  }

  /** The scene shines past white when the browser, the screen and the viewer all allow it. */
  private applyHdr() {
    const ready = this.canHdr && screenIsHdr()
    setHdr(ready && useStore.getState().settings.hdr)
    useStore.setState({ hdrReady: ready })
  }

  /** Photographs and their shared sheet, once for both views that use them. Null leaves the drawn glows. */
  private loadAtlas(): Promise<Texture | null> {
    return (this.atlas ??= Promise.all([loadPhotos(), this.textures.sheet(`photos/${this.tier.maxTexture > 2048 ? 'atlas' : 'thumbs'}.webp`).catch(() => null)]).then(([, sheet]) => sheet))
  }

  private addStars(which: 'faint' | 'deep') {
    void this.sky?.load(which).then((b) => { if (b && !b.mesh.parent) this.scene.add(b.mesh); this.wake() })
  }

  private async loadSky() {
    const sky = await Sky.load(this.textures.blank, this.logDepth).catch(() => null)
    if (!sky) return
    this.sky = sky
    this.scene.add(sky.bright.mesh)
    this.scene.add(sky.tiles.group)
    sky.tiles.onChange = () => this.wake()
    void this.fitSky()
    if (this.tier.faintStars) this.addStars('faint')
    // The nebulae and galaxies behind the planets wait until the planets themselves are there.
    for (let i = 0; i < 40 && (!useStore.getState().ready || this.textures.pendingCount > 0); i++) await new Promise((done) => setTimeout(done, 150))
    if (this.running) await this.needPlanetarium()
    this.wake()
  }

  private skyShown = 0
  private skyJob: Promise<void> = Promise.resolve()
  /** Brings the Milky Way to the size this quality allows, small first, and lets the size before it go. Tiles sharpen its bright band: see skyTiles.ts. */
  private fitSky() {
    return (this.skyJob = this.skyJob.then(async () => {
      const sky = this.sky
      for (;;) {
        const top = Math.min(4096, this.tier.maxTexture), shown = this.skyShown
        if (!sky || shown === top) return
        const size = shown ? top : 2048
        const map = await this.textures.request('milky-way', size, true)
        if (!map) return
        sky.setMap(map, size); this.skyShown = size
        if (shown) this.textures.release('milky-way', shown); else this.scene.add(sky.milkyWay)
      }
    }))
  }

  /** Builds the planetarium the first time someone looks up. */
  private async needPlanetarium(): Promise<Planetarium | null> {
    if (this.planetarium) return this.planetarium
    const [data, atlas] = await Promise.all([loadWholeSky().catch(() => null), this.loadAtlas()])
    if (!data || !this.sky || this.planetarium) return this.planetarium
    const p = (this.planetarium = new Planetarium(this.world, this.sky, data, this.tier.airSteps, this.logDepth, this.textures, atlas))
    for (const m of p.meshes) { m.visible = false; this.scene.add(m) }
    await this.warm(p.meshes, 'sky')
    return p
  }

  private async needDeep(): Promise<DeepSpace | null> {
    if (this.deep) return this.deep
    const [data, atlas] = await Promise.all([loadWholeSky().catch(() => null), this.loadAtlas()])
    if (!data || !this.sky || this.deep) return this.deep
    const d = (this.deep = new DeepSpace(data, this.sky, this.textures, atlas, this.tier.faintStars, this.tier.volumeSteps))
    for (const m of d.meshes) { m.visible = false; this.scene.add(m) }
    await this.warm(d.meshes, 'deep')
    return d
  }

  private async loadSmall() {
    const c = await loadCatalogue()
    if (!this.running) return
    this.catalogue = c
    for (const id of ['ceres', 'eris', 'haumea', 'makemake']) { const r = c.smallById.get(id); if (r) this.world.add(smallBody(r, c.tables[id])) }
    if (c.small.length) {
      this.cloud = new SmallCloud(c.small, this.logDepth)
      this.scene.add(this.cloud.points.mesh)
      for (const s of this.world.list) this.cloud.hide(s.body.id, true)
    }
    this.updateNotable(useStore.getState())
    useStore.setState({ catalogueReady: true })
  }

  /** The best known asteroids, comets and spacecraft join the scene while their names or paths are switched on. */
  private updateNotable(s: AppState) {
    const c = this.catalogue
    if (!c) return
    const want = new Set<string>([
      ...(s.settings.smallOrbits || s.settings.smallNames ? Object.keys(c.tables).filter((id) => c.smallById.has(id)) : []),
      ...(s.settings.smallNames ? Object.keys(c.probes) : []),
    ])
    for (const id of want) {
      if (this.notable.has(id) || (this.world.states.has(id) && !this.guests.includes(id))) continue
      const row = c.smallById.get(id)
      if (!this.world.states.has(id)) this.world.add(row ? smallBody(row, c.tables[id]) : probeBody(id, c.probes[id]))
      if (row) this.cloud?.hide(id, true)
      this.guests = this.guests.filter((g) => g !== id)
      this.notable.add(id)
      this.place(id)
    }
    for (const id of [...this.notable]) {
      if (want.has(id)) continue
      this.notable.delete(id)
      if (id === s.selected || id === this.rig.target || id === s.measure?.a || id === s.measure?.b) this.guests.push(id)
      else this.retire(id)
    }
  }

  /** Brings any catalogued object into the scene. False when nothing has that id. */
  activate(id: string): boolean {
    if (this.world.states.has(id)) return true
    const c = this.catalogue
    if (id === RING_POINT) { this.world.add(ringPoint()); this.place(id); return true }
    if (!c) return false
    const row = c.smallById.get(id)
    const minor = row ? undefined : c.moons.find((m) => m.id === id)
    if (row) { this.world.add(smallBody(row, c.tables[id])); this.cloud?.hide(id, true) }
    else if (minor) this.world.add(minorMoonBody(minor))
    else if (c.probes[id]) this.world.add(probeBody(id, c.probes[id]))
    else return false
    this.place(id)
    this.guests.push(id)
    const s = useStore.getState()
    while (this.guests.length > 10) {
      const old = this.guests.find((g) => g !== id && g !== s.selected && g !== this.rig.target && g !== s.measure?.a && g !== s.measure?.b)
      if (!old) break
      this.retire(old)
    }
    return true
  }

  /**
   * Enlarged planets crowd each other once the camera is beside one of them, so the other systems
   * step back in size. Their directions never change, and true scale needs none of this.
   */
  private emphasise(dt: number) {
    const target = this.world.get(this.rig.target), root = (target.parent ?? target).body.id
    const r = this.screen.get(root)?.r ?? 0
    const p = this.scaleParams
    const enlarged = Math.min(1, Math.max(0, (1 - p.distancePower) / 0.4))
    const near = root === 'sun' ? 0 : Math.min(1, r / (this.height * 0.1)) * enlarged
    const k = 1 - Math.exp(-2.4 * dt)
    for (const s of this.world.list) {
      if (s.parent) continue
      const goal = s.body.id === root ? 1 : 1 - (s.body.kind === 'star' ? 0.55 : 0.8) * near
      s.emphasis += (goal - s.emphasis) * k
    }
  }

  private place(id: string) { this.world.place(this.world.get(id), this.clock.ms, this.scaleParams); this.project() }

  private retire(id: string) {
    this.guests = this.guests.filter((g) => g !== id)
    this.world.remove(id)
    this.screen.delete(id); this.paths.delete(id)
    this.views.get(id)?.dispose(); this.views.delete(id)
    this.comets.get(id)?.dispose(); this.comets.delete(id)
    this.cloud?.hide(id, false)
  }

  /** Loads a planet's many small moons while it is the centre of attention, and lets them go after. */
  private updateMinors(state: AppState) {
    if (!this.catalogue) return
    const f = this.world.get(this.rig.target)
    const root = (f.parent ?? f).body.id
    if (root === this.minorsOf) return
    this.minorsOf = root
    for (const s of [...this.world.list]) if (s.body.minor && s.body.parent !== root && s.body.id !== state.selected && !this.guests.includes(s.body.id)) this.retire(s.body.id)
    for (const m of this.catalogue.moons) if (m.parent === root) this.world.add(minorMoonBody(m))
  }

  private onState(s: AppState, p: AppState) {
    if (s.settings !== p.settings) this.updateNotable(s)
    if (s.scale !== p.scale && this.mode === 'solar') this.setScale(s.scale)
    if (s.place !== p.place && this.planetarium && this.mode === 'sky') this.standAt(s.place)
    if (s.quality !== p.quality) this.setQuality(s.quality === 'auto' ? guessTier(s.renderer === 'WebGPU') : s.quality)
    if (s.settings.bloom !== p.settings.bloom) this.dropPipelines()
    if (s.settings.hdr !== p.settings.hdr) this.applyHdr()
    if (s.playing !== p.playing) this.clock.playing = s.playing
    if (s.rate !== p.rate) { this.clock.rate = s.rate; if (this.until && this.until.rate !== s.rate) this.until = null }
  }

  setQuality(q: Quality) {
    this.tier = TIERS[q]
    this.governor.scale = 1
    this.textures.maxSize = this.tier.maxTexture
    this.textures.budget = this.tier.textureMemory
    for (const view of this.views.values()) view.dispose()
    this.views.clear()
    if (this.tier.faintStars) this.addStars('faint')
    void this.fitSky()
    useStore.setState({ activeQuality: q })
    this.dropPipelines()
    this.resize()
  }

  private get pipe() {
    const kind = this.mode === 'deep' ? 'plain' : 'edges'
    return (this.pipes[kind] ??= this.buildPipeline(kind === 'plain' ? 0 : this.tier.samples))
  }

  private dropPipelines() {
    for (const p of Object.values(this.pipes)) { p.pipeline.dispose(); p.bloom?.dispose?.(); p.pass.dispose?.() }
    this.pipes = {}
  }

  private buildPipeline(samples: number) {
    const pipeline = new RenderPipeline(this.renderer)
    const pass = t.pass(this.scene, this.rig.camera, { samples })
    let out: N = pass.getTextureNode('output'), glow: N = null
    if (this.tier.bloom && useStore.getState().settings.bloom) {
      glow = bloom(out, 0.42, 0.72, 1.05)
      glow.setResolutionScale(this.tier.bloomScale)
      out = out.add(glow)
    }
    pipeline.outputColorTransform = false
    pipeline.outputNode = toScreen(out)
    return { pipeline, pass, bloom: glow }
  }

  /** Prepares the shaders of layers that are about to appear, off the main thread where the browser can, so the first frame does not stall. */
  private async warm(meshes: Mesh[], mode: Mode) {
    const before = meshes.map((m) => m.visible), now = this.mode
    const rest = this.scene.children.filter((c) => c.visible && !meshes.includes(c as Mesh))
    this.mode = mode
    const { pass } = this.pipe
    this.mode = now
    for (const m of meshes) m.visible = true
    for (const c of rest) c.visible = false
    const done = pass.compileAsync(this.renderer) as Promise<void>
    meshes.forEach((m, i) => { m.visible = before[i] })
    for (const c of rest) c.visible = true
    await done.catch(() => undefined)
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
    if (this.mode === 'sky') { const s = useStore.getState().place.lat < 0 ? 0 : 180; this.planetarium?.face(s, 26, 78); return }
    if (this.mode === 'deep') { this.deep?.goTo(GALAXY_ID, seconds + 1); return }
    const s = this.world.get('sun')
    const reach = drawnDistance(this.scaleParams, 30 * AU) * (this.width < this.height ? 2.5 : 1.55)
    this.rig.up = [0, 0, 1]
    this.rig.flyTo(this.world, { target: 'sun', yaw: this.rig.pose().yaw, pitch: 0.42, distance: reach / s.radius }, seconds)
    useStore.setState({ focus: 'sun', flying: false })
  }

  /** Goes to a body, arriving on its sunlit side with a little shadow showing. */
  focus(id: string, pose: Partial<ViewPose> = {}, seconds = 2.8) {
    if (!this.activate(id)) return
    const s = this.world.get(id)
    const f = FRAMING[id] ?? { distance: s.body.kind === 'moon' ? 4.6 : s.body.kind === 'comet' ? 26 : 4.2, pitch: 0.2 }
    const toSun = norm(scale(s.pos, -1))
    const yaw = id === 'sun' ? this.rig.pose().yaw : Math.atan2(toSun[1], toSun[0]) + 0.85
    const narrow = this.width < this.height ? 1.8 : 1
    this.rig.flyTo(this.world, { target: id, yaw, pitch: f.pitch, distance: f.distance * narrow, ...pose }, seconds)
    useStore.setState({ focus: id, flying: false })
  }

  /** Selects a body, or a place on one given as "body/place". */
  select(id: string | null) {
    // Ids with a colon, such as "mission:luna-3", have a panel but no place in the scene.
    const body = id?.split('/')[0]
    if (id && body && !id.includes(':') && !this.activate(body)) return
    // While measuring, the next body chosen is the other end of the line.
    const m = useStore.getState().measure
    if (m && !m.b) { if (body && !body.includes(':') && body !== m.a) useStore.setState({ measure: { a: m.a, b: body } }); return }
    useStore.setState({ selected: id })
  }

  /** Selects and travels in one step. Places are viewed from above and the view turns with the ground. */
  goTo(id: string, seconds?: number) {
    if (this.goToSky(id)) return
    this.select(id)
    const place = FEATURES.find((f) => f.id === id)
    if (place) { this.visit(place, seconds); return }
    if (!this.world.states.has(id)) return
    if (id === RING_POINT) this.focus(id, { distance: 26, pitch: 0.3 }, seconds)
    else this.focus(id, {}, seconds)
  }

  /** Handles a destination that belongs to, or is wanted in, the sky and deep-space views. */
  private goToSky(id: string): boolean {
    const beyond = /^(star|dso|con):/.test(id)
    if (this.mode === 'solar' && !beyond) return false
    if (id === GALAXY_ID) { this.select(id); if (this.mode === 'deep') this.deep!.goTo(id); else void this.travel('deep', id); return true }
    if (this.mode === 'deep') {
      if ((beyond || id === 'sun') && this.deep!.goTo(id)) { this.select(id); return true }
      void this.travel(beyond ? 'sky' : 'solar', id)
      return true
    }
    if (this.mode === 'solar') { void this.travel('sky', id); return true }
    if (!beyond && !id.includes(':') && !id.includes('/') && id !== RING_POINT) this.activate(id)
    if (id.startsWith('mission:')) { this.select(id); return true }
    const p = this.planetarium!
    if (!p.direction(id) || this.world.states.get(id)?.hidden) { void this.travel('solar', id); return true }
    this.select(id)
    p.look(id, p.tracked === id)
    return true
  }

  private wait(seconds: number) { return new Promise<void>((done) => { this.waits.push({ until: this.real + (this.rig.reducedMotion ? Math.min(seconds, 0.25) : seconds), done }) }) }

  private standAt(place: Place) {
    const p = this.planetarium!
    p.spot = { lat: place.lat, lon: place.lon }
    p.ground = this.world.states.has(place.body) ? place.body : 'earth'
    if (p.tracked === p.ground) p.tracked = null
  }

  /** Swaps what is drawn. The camera work around it hides the seam. */
  private setMode(mode: Mode) {
    if (this.mode === 'solar' && mode !== 'solar') this.home ??= this.rig.pose()
    this.mode = mode
    this.morph = null
    // Everything beyond the Solar System view is at true scale.
    this.scaleParams = SCALES[mode === 'solar' ? useStore.getState().scale : 'scientific']
    if (mode !== 'solar') for (const s of this.world.list) s.emphasis = 1
    if (mode === 'sky') this.standAt(useStore.getState().place)
    this.hovered = null
    useStore.setState({ mode, flying: false, ...(mode !== 'solar' && { event: null, measure: null }), ...(mode !== 'sky' && { aim: null }) })
    this.world.update(this.clock.ms, this.scaleParams)
  }

  /**
   * Moves between the Solar System, the night sky and deep space. Going down to the ground flies to
   * the observer's place first; going out to the stars keeps the same line of sight, so the Sun
   * shrinks to a star with no cut.
   */
  async travel(to: Mode, target?: string) {
    const from = this.mode
    const trip = ++this.journey
    const over = () => trip !== this.journey || !this.running
    if (from === to) { if (target) this.goTo(target); useStore.setState({ travelling: false, veil: false }); return }
    const { place } = useStore.getState()
    useStore.setState({ travelling: true, veil: false })
    const [p, d] = [to === 'sky' || from === 'sky' ? await this.needPlanetarium() : null, to === 'deep' || from === 'deep' ? await this.needDeep() : null]
    if (over()) return
    if ((to === 'sky' && !p) || (to === 'deep' && !d)) { useStore.setState({ travelling: false, notice: 'The star catalogue could not be loaded. Check the connection and try again.' }); return }
    if (this.rig.mode === 'fly') this.rig.leaveFly(this.world)
    if (target) this.select(target)
    else { const s = useStore.getState().selected; if (to === 'solar' && s && /^(star|dso|con):/.test(s)) this.select(null) }

    if (from === 'solar' && to === 'deep') {
      this.home = this.rig.pose()
      const { yaw } = this.home
      this.rig.flyTo(this.world, { target: 'sun', yaw, pitch: 0.42, distance: (this.rig.maxDistance * 0.98) / this.world.get('sun').radius }, 1.9)
      await this.wait(1.7)
      if (over()) return
      this.setMode('deep')
      d!.start(yaw, 0.42, 0.0025)
      if (!target || !d!.goTo(target, 5)) d!.goTo(GALAXY_ID, 5.4)
    } else if (from === 'deep' && to === 'solar') {
      d!.goTo('sun', 2.6, 0.0025)
      await this.wait(2.5)
      if (over()) return
      this.setMode('solar')
      const { yaw, pitch } = d!.pose
      this.rig.flyTo(this.world, { target: 'sun', yaw, pitch, distance: (this.rig.maxDistance * 0.98) / this.world.get('sun').radius }, 0)
      this.comeHome(target)
    } else {
      if (from === 'solar') {
        this.home = this.rig.pose()
        const body = this.world.states.has(place.body) ? place.body : 'earth'
        this.rig.flyTo(this.world, { target: body, yaw: place.lon * DEG, pitch: place.lat * DEG, distance: 1.12, locked: true }, 2.2)
        await this.wait(1.75)
        if (over()) return
      }
      useStore.setState({ veil: true })
      await this.wait(0.45)
      if (over()) return
      this.setMode(to)
      if (to === 'sky') {
        this.world.update(this.clock.ms, this.scaleParams)
        p!.stand()
        p!.jump(place.lat < 0 ? 0 : 180, 26, 78)
        if (target && p!.direction(target)) p!.look(target, false, 0.01)
      } else if (to === 'deep') {
        d!.start(0.6, 0.4, 40)
        d!.goTo(target ?? GALAXY_ID, 3.6)
      } else {
        this.rig.flyTo(this.world, { target: place.body, yaw: place.lon * DEG, pitch: place.lat * DEG, distance: 1.12, locked: true }, 0)
        this.comeHome(target)
      }
      await this.wait(0.12)
      if (over()) return
    }
    useStore.setState({ travelling: false, veil: false })
  }

  /** Back to where the Solar System was left, or on to a new destination in it. */
  private comeHome(target?: string) {
    const pose = this.home
    this.home = null
    if (target) this.goTo(target)
    else if (pose && this.world.states.has(pose.target)) { this.rig.flyTo(this.world, pose, 2.6); useStore.setState({ focus: pose.target }) }
    else this.overview()
  }

  /** Changes view, moment and scale behind a brief blackout, for jumps too large to fly through. */
  private async cut(to: Mode, ms: number, live: () => boolean, scaleMode?: ScaleMode, place?: Place): Promise<boolean> {
    const found = to === 'sky' ? await this.needPlanetarium() : to === 'deep' ? await this.needDeep() : true
    if (!live()) return false
    if (!found) { useStore.setState({ notice: 'The star catalogue could not be loaded. Check the connection and try again.' }); return false }
    useStore.setState({ veil: true, travelling: false })
    await this.wait(0.45)
    if (!live()) return false
    if (this.rig.mode === 'fly') this.rig.leaveFly(this.world)
    if (place) useStore.setState({ place })
    this.clock.set(ms)
    if (scaleMode) useStore.setState({ scale: scaleMode })
    if (to !== this.mode) this.setMode(to)
    this.morph = null
    this.scaleParams = SCALES[to === 'solar' ? useStore.getState().scale : 'scientific']
    this.world.update(this.clock.ms, this.scaleParams)
    if (to === 'sky') { this.standAt(useStore.getState().place); this.planetarium!.stand() }
    return true
  }

  /** Carries out one stop of a tour. Resolves true on arrival, false when something else took over. */
  async show(shot: Shot, seconds = 3.2): Promise<boolean> {
    let trip = ++this.journey
    const live = () => trip === this.journey && this.running
    this.until = null
    this.drift = 0
    useStore.setState({ veil: false })
    const to = shot.mode ?? 'solar', ms = shot.date ? Date.parse(shot.date) : this.clock.ms
    const far = Math.abs(ms - this.clock.ms) > 10 * 86_400_000 || (shot.place !== undefined && to === 'sky')
    if (far) { if (!(await this.cut(to, ms, live, shot.scale, shot.place))) return false; seconds = 0 }
    else {
      // Framing needs the bodies where they will be, so the clock arrives first.
      if (shot.date) { useStore.setState({ playing: false }); this.clock.glide(ms, 1.2); await this.wait(1.3); if (!live()) return false }
      if (to !== this.mode) {
        const going = this.travel(to, to === 'solar' ? undefined : shot.at)
        trip = this.journey
        await going
        if (!live() || this.mode !== to) return false
      }
      if (shot.scale && shot.scale !== useStore.getState().scale) { useStore.setState({ scale: shot.scale }); await this.wait(1.9); if (!live()) return false }
    }
    const mark = shot.mark === undefined ? shot.at ?? null : shot.mark
    this.select(mark)
    useStore.setState({ lenses: { heat: false, storm: false, bare: shot.bare ?? false } })
    if (to === 'deep') { this.deep!.goTo(shot.at ?? 'sun', seconds && 5, shot.distance); seconds = seconds && 5 }
    else if (to === 'sky') { if (shot.at) this.planetarium!.look(shot.at, false, seconds && 2, shot.fov && shot.fov * Math.max(1, Math.min(1.8, (1.25 * this.height) / this.width))) }
    else this.frameShot(shot, seconds)
    useStore.setState({ rate: shot.rate || 1, playing: (shot.rate ?? 1) > 0 })
    await this.wait(far ? 0.15 : seconds * 0.85)
    if (!live()) return false
    useStore.setState({ veil: false })
    if (to === 'solar' && !this.rig.locked && !this.rig.reducedMotion) this.drift = 0.012
    return true
  }

  /** Drops whatever journey is under way and leaves the camera where it was heading. */
  halt() { this.journey++; useStore.setState({ veil: false, travelling: false }) }

  private frameShot(shot: Shot, seconds: number) {
    const place = FEATURES.find((f) => f.id === shot.at)
    if (place) { this.visit(place, seconds); return }
    const tall = Math.max(1, (1.5 * this.height) / this.width)
    const angle = (d: Vec3) => Math.atan2(d[1], d[0])
    if (!shot.at) {
      const aside = shot.beside && this.activate(shot.beside) ? angle(this.world.get(shot.beside).pos) - Math.PI / 2 : undefined
      const reach = drawnDistance(this.scaleParams, (shot.wide ?? 32) * AU) * 1.5 * tall
      this.rig.flyTo(this.world, { target: 'sun', yaw: aside ?? this.rig.pose().yaw, pitch: (shot.pitch ?? 24) * DEG, distance: reach / this.world.get('sun').radius }, seconds)
      useStore.setState({ focus: 'sun', flying: false })
      return
    }
    if (!this.activate(shot.at)) return
    const s = this.world.get(shot.at), pose: Partial<ViewPose> = {}
    if (shot.pitch !== undefined) pose.pitch = shot.pitch * DEG
    if (shot.distance !== undefined) pose.distance = shot.distance * (shot.beside ? tall : Math.min(1.8, tall))
    const sunward = angle(scale(s.pos, -1))
    if (shot.turn !== undefined) pose.yaw = sunward + shot.turn * DEG
    if (shot.from) { const d = norm(sub(this.world.get(shot.from).pos, s.pos)); pose.yaw = angle(d); pose.pitch = Math.asin(d[2]) }
    // Of the two sides that show both bodies, the one the Sun lights.
    if (shot.beside) { const a = angle(sub(this.world.get(shot.beside).pos, s.pos)); pose.yaw = Math.cos(a + Math.PI / 2 - sunward) > 0 ? a + Math.PI / 2 : a - Math.PI / 2 }
    // Height above the equator, on the side the Sun lights, however the planet leans.
    if (shot.tilt !== undefined) {
      const p = s.orientation.z, yaw = pose.yaw ?? sunward + 0.85, up = Math.sin(shot.tilt * DEG) * (dot(p, s.pos) < 0 ? 1 : -1)
      const a = p[0] * Math.cos(yaw) + p[1] * Math.sin(yaw), r = Math.hypot(a, p[2]), mid = Math.atan2(p[2], a), off = Math.acos(Math.max(-1, Math.min(1, up / r)))
      const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
      pose.yaw = yaw
      pose.pitch = [wrap(mid - off), wrap(mid + off)].sort((x, y) => Math.abs(x) - Math.abs(y))[0]
    }
    this.focus(shot.at, pose, seconds)
  }

  // Saved viewpoints ------------------------------------------------------------------------------

  /** The current view as numbers, with a small picture of it. */
  async record(): Promise<Pick<SavedView, 'ms' | 'mode' | 'scale' | 'selected' | 'place' | 'camera' | 'thumb'>> {
    const { selected, scale: scaleMode, place } = useStore.getState()
    const p = this.planetarium
    const camera: CameraRecord = this.mode === 'sky' && p ? { kind: 'sky', ...p.aimed, tracked: p.tracked } : this.mode === 'deep' && this.deep ? { kind: 'deep', ...this.deep.record() }
      : this.rig.mode === 'fly' ? { kind: 'fly', ...this.rig.flightState() } : { kind: 'orbit', pose: this.rig.pose() }
    const thumb = await new Promise<string>((done) => { this.snap = done })
    return { ms: this.clock.ms, mode: this.mode, scale: scaleMode, selected, place, camera, thumb }
  }

  /** Returns to a saved view, at the moment it was saved. */
  async restore(v: SavedView) {
    const trip = ++this.journey
    const live = () => trip === this.journey && this.running
    this.until = null
    this.drift = 0
    useStore.setState({ playing: false, event: null, measure: null, veil: false })
    const c = v.camera
    const far = Math.abs(v.ms - this.clock.ms) > 40 * 86_400_000 || v.mode !== this.mode || c.kind === 'fly' || this.rig.mode === 'fly' || v.scale !== useStore.getState().scale || c.kind === 'sky'
    if (far) { if (!(await this.cut(v.mode, v.ms, live, v.scale, v.mode === 'sky' ? v.place : undefined))) return } else this.clock.glide(v.ms, 1.6)
    this.select(v.selected)
    if (c.kind === 'orbit' && this.activate(c.pose.target)) { this.rig.flyTo(this.world, c.pose, far ? 0 : 2.4); useStore.setState({ focus: c.pose.target, flying: false }) }
    else if (c.kind === 'fly' && this.activate(c.target)) { this.rig.restoreFlight(this.world, c); useStore.setState({ focus: c.target, flying: true }) }
    else if (c.kind === 'sky') { this.planetarium!.jump(c.az, c.alt, c.fov); if (c.tracked) this.planetarium!.look(c.tracked, false, 0.01, c.fov) }
    else if (c.kind === 'deep') this.deep!.restore(c)
    await this.wait(0.15)
    if (live()) useStore.setState({ veil: false })
  }

  private takePicture() {
    if (!this.snap) return
    const from = this.renderer.domElement, w = 240, h = 150, k = Math.max(w / from.width, h / from.height)
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    c.getContext('2d')!.drawImage(from, (w - from.width * k) / 2, (h - from.height * k) / 2, from.width * k, from.height * k)
    this.snap(c.toDataURL('image/webp', 0.72))
    this.snap = null
  }

  /** Moves the clock to an event and frames what happens there. */
  showEvent(e: SkyEvent, seconds = 2.8) {
    if (this.mode !== 'solar') { this.setMode('solar'); this.home = null }
    useStore.setState({ event: e, playing: false, selected: null, measure: null })
    this.until = null
    this.clock.playing = false
    this.clock.glide(e.ms, Math.max(0.1, Math.min(2.2, seconds)))
    const at = (id: string) => heliocentricPosition(this.world.get(id).body, e.ms, (x) => this.world.states.get(x)?.body)
    const toward = (v: Vec3): Pick<ViewPose, 'yaw' | 'pitch'> => { const u = norm(v); return { yaw: Math.atan2(u[1], u[0]), pitch: Math.asin(u[2]) } }
    const narrow = this.width < this.height ? 1.5 : 1
    const earth = at('earth')
    if (e.kind === 'solar-eclipse') {
      // Stand between the Sun and the shadow, so the dark spot faces the viewer.
      const s = this.world.get('earth'), o = bodyOrientation(s.body, s.rel, e.ms)
      const c = (e.lat ?? 0) * DEG, l = (e.lon ?? 0) * DEG
      const spot = e.lat === undefined ? scale(earth, -1) : add(add(scale(o.x, Math.cos(c) * Math.cos(l)), scale(o.y, Math.cos(c) * Math.sin(l))), scale(o.z, Math.sin(c)))
      this.rig.flyTo(this.world, { target: 'earth', ...toward(add(norm(spot), scale(norm(earth), -0.25))), distance: 3 * narrow, up: o.z }, seconds)
    } else if (e.kind === 'lunar-eclipse') this.rig.flyTo(this.world, { target: 'moon', ...toward(sub(earth, at('moon'))), distance: 4.4 * narrow, up: bodyOrientation(this.world.get('moon').body, this.world.get('moon').rel, e.ms).z }, seconds)
    else if (e.kind === 'season') { const p = toward(scale(earth, -1)); this.rig.flyTo(this.world, { target: 'earth', yaw: p.yaw + 1.35, pitch: 0.08, distance: 4.6 * narrow }, seconds) }
    else {
      const reach = Math.max(1, ...e.bodies.filter((b) => b !== 'moon').map((b) => len(at(b)) / AU))
      this.rig.flyTo(this.world, { target: 'sun', yaw: Math.atan2(earth[1], earth[0]) - 0.5, pitch: 0.95, distance: (drawnDistance(this.scaleParams, reach * AU) * 3.1 * narrow) / drawnRadius(this.scaleParams, this.world.get('sun').body.radii[0]) }, seconds)
    }
    useStore.setState({ focus: this.rig.target, flying: false })
  }

  /** Replays an event over about twenty seconds, then stops the clock. */
  playEvent(e: SkyEvent) {
    const span = e.kind === 'season' ? 0.5 * 86_400_000 : 25 * 86_400_000
    const from = e.from ?? e.ms - span, to = e.to ?? e.ms + span
    const rate = (to - from) / 20_000
    this.clock.set(from)
    this.until = { ms: to, rate }
    useStore.setState({ rate, playing: true })
  }

  private visit(f: Feature, seconds = 2.8) {
    const km = this.world.get(f.body).body.radii[0]
    const wide = /basin|system|sheet|Highland|region|cap|plain|terrain|Desert|Sea|forest/i.test(f.kind)
    this.rig.flyTo(this.world, { target: f.body, yaw: f.lon * DEG, pitch: (f.lat - Math.sign(f.lat || 1) * 9) * DEG, distance: 1 + (wide ? 1.1 : km > 4000 ? 0.42 : 0.75), locked: true }, seconds)
    useStore.setState({ focus: f.body, flying: false })
  }

  // Hands on the scene ----------------------------------------------------------------------------

  /** Drags the picture by pixels. */
  turn(dx: number, dy: number) {
    this.drift = 0
    const x = dx / this.height, y = dy / this.height
    if (this.mode === 'sky') this.planetarium?.turn(x, y)
    else if (this.mode === 'deep') this.deep?.turn(x * Math.PI, y * Math.PI)
    else { const k = Math.PI * (this.rig.mode === 'fly' ? this.rig.camera.fov / 60 : 1); this.rig.rotate(x * k, y * k) }
  }
  /** Turns the viewer: right and up are positive. */
  steer(x: number, y: number) {
    this.drift = 0
    if (this.mode === 'sky') this.planetarium?.turn(-x * 0.5, y * 0.5)
    else if (this.mode === 'deep') this.deep?.turn(x, y)
    else { const k = this.rig.mode === 'fly' ? -1 : 1; this.rig.rotate(x * k, y * k) }
  }
  zoom(amount: number) {
    if (this.mode === 'sky') this.planetarium?.zoom(amount)
    else if (this.mode === 'deep') this.deep?.zoom(amount)
    else this.rig.zoom(amount, this.world)
  }
  pan(x: number, y: number) { if (this.mode === 'solar') this.rig.panBy(x, y) }

  setFlying(on: boolean) {
    if (this.mode !== 'solar') return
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

  private awake = 0
  private drawnAt = 0
  private rested = false
  private readonly still = { q: new Quaternion(), fov: 0, distance: 0 }
  /** Keeps drawing at full speed for a while. */
  wake(ms = 1500) { this.awake = Math.max(this.awake, performance.now() + ms) }

  /** Milliseconds a still picture may stand before it is drawn again. */
  private rest(state: AppState): number {
    const c = this.clock
    // Leaving the Solar System can stop its camera in mid-flight, so that camera counts only there.
    if (c.gliding || Math.abs(c.speed) > 1000 || this.waits.length || this.morph || this.snap || (this.mode === 'solar' && (this.drift || this.rig.flying || this.rig.mode === 'fly')) || state.travelling || state.veil || !state.ready || this.textures.pendingCount > 0) return 0
    if (this.mode === 'deep' ? this.deep?.busy : this.planetarium?.busy) return 0
    // In real time nothing on screen moves a pixel in this long, unless the view is magnified and the sky turns under it.
    const drift = this.mode === 'sky' ? 0.3 / (7.3e-5 * this.pixelsPerRadian * this.renderer.getPixelRatio()) : Infinity
    // The surface of the Sun, a comet's tail and a storm move on their own.
    const lively = this.mode !== 'deep' && (state.lenses.storm || (state.settings.solarActivity && (this.screen.get('sun')?.r ?? 0) > 40 && this.screen.get('sun')!.visible) || this.world.list.some((s) => s.body.kind === 'comet' && this.screen.get(s.body.id)?.visible && len(sub(s.drawn, this.rig.position)) < s.radius * 4e4))
    return Math.min(lively ? 30 : 100, drift * 1000)
  }

  private frame(now: number) {
    if (!this.running) return
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)), state = useStore.getState()
    const resting = now > this.awake && now - this.drawnAt < this.rest(state) - 4
    // Only an unbroken run of drawn frames says how fast the device is.
    if (!resting && !this.rested && this.governor.sample(now - this.last)) this.resize()
    this.rested = resting
    this.last = now
    this.real += dt
    this.clock.tick(dt)
    if (resting) { this.publish(state, now); return }
    this.drawnAt = now
    if (this.until && this.clock.ms >= this.until.ms) { this.until = null; this.clock.playing = false; useStore.setState({ playing: false, rate: 1 }) }
    this.stepScale(dt)
    if (this.drift && this.mode === 'solar' && !this.rig.flying) this.rig.rotate(-this.drift * dt, 0)
    for (const w of this.waits.filter((x) => this.real >= x.until)) { this.waits.splice(this.waits.indexOf(w), 1); w.done() }
    if (this.mode === 'solar') { this.updateMinors(state); this.emphasise(dt) }
    this.world.update(this.clock.ms, this.scaleParams, this.clock.ms - this.lastMs)
    this.lastMs = this.clock.ms
    this.input.update(dt)
    const sky = this.mode === 'sky' ? this.planetarium! : null, deep = this.mode === 'deep' ? this.deep! : null
    if (sky) {
      sky.stand()
      this.rig.position = sky.eye
      this.rig.camera.fov = sky.aim(dt, this.rig.reducedMotion, this.rig.camera.quaternion)
      this.rig.frame(dt, this.width, this.height)
    } else if (deep) {
      deep.aim(dt, this.rig.reducedMotion, this.rig.camera.quaternion)
      this.rig.camera.fov = 45
      this.rig.frame(dt, this.width, this.height)
    } else this.rig.update(this.world, dt, this.width, this.height)
    this.rig.setDepthRange(this.nearestSurface(), this.logDepth)
    this.project()
    this.updateBodies(state, now)
    this.updateSky(state, now, dt)
    this.updateLines(state)
    this.updateSmall(state, dt)
    this.pipe.pipeline.render()
    this.takePicture()
    this.overlay.draw(this.marks(state), this.width, this.height, this.hovered, (g) => {
      this.lens(g, state, dt)
      sky?.symbols(g, state.settings, this.width, this.height, this.pixelsPerRadian, this.toView)
    })

    const q = this.rig.camera.quaternion, reach = deep ? deep.distance : this.rig.distanceInRadii
    if (Math.abs(q.dot(this.still.q)) < 1 - 1e-10 || Math.abs(this.still.fov / this.rig.camera.fov - 1) > 1e-5 || Math.abs(this.still.distance / reach - 1) > 1e-5) this.wake()
    this.still.q.copy(q); this.still.fov = this.rig.camera.fov; this.still.distance = reach
    this.publish(state, now)
  }

  /** Reports to the interface a few times a second, and tidies memory now and then. */
  private publish(state: AppState, now: number) {
    const sky = this.mode === 'sky' ? this.planetarium : null, deep = this.mode === 'deep' ? this.deep : null
    if (now - this.lastPublish > 100) {
      this.lastPublish = now
      if (sky) useStore.setState({ aim: sky.aimReport() })
      if (deep && Math.abs(deep.fromSun - state.fromSun) > state.fromSun * 0.002) useStore.setState({ fromSun: deep.fromSun })
      if (state.nowMs !== this.clock.ms || state.playing !== this.clock.playing) useStore.setState({ nowMs: this.clock.ms, playing: this.clock.playing })
      if (!state.ready && this.views.size > 0 && this.textures.pendingCount === 0) useStore.setState({ ready: true })
    }
    if (now - this.lastSweep > 5000) { this.lastSweep = now; this.textures.sweep(now) }
  }

  /** Gap from the camera to the closest drawn surface, scene units. */
  nearestSurface(): number {
    let best = Infinity
    if (this.mode === 'deep') return 1
    for (const s of this.world.list) {
      if (this.mode === 'sky' && s.body.id === this.planetarium!.ground) continue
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
      p.visible = !s.hidden && front && p.x > -p.r && p.x < this.width + p.r && p.y > -p.r && p.y < this.height + p.r
      this.screen.set(s.body.id, p)
    }
  }

  private updateSmall(state: AppState, dt: number) {
    const cloud = this.cloud
    if (cloud) {
      cloud.points.mesh.visible = this.mode === 'solar'
      if (this.mode === 'solar') cloud.update(this.clock.ms, this.scaleParams, this.rig.position, this.renderer.getPixelRatio(), state.settings.smallBodies)
      this.batchFrame(cloud.points)
      // Beside a planet the belt is only backdrop.
      const t = this.world.get(this.rig.target), root = t.parent ?? t
      cloud.points.uniforms.opacity.value = root.body.kind === 'star' ? 0.75 : 0.75 - 0.5 * Math.min(1, (this.screen.get(root.body.id)?.r ?? 0) / 80)
    }
    for (const s of this.world.list) {
      if (s.body.kind !== 'comet') continue
      let c = this.comets.get(s.body.id)
      if (!c) { this.comets.set(s.body.id, (c = new CometView())); this.scene.add(c.group) }
      c.group.visible = this.mode !== 'deep'
      if (this.mode === 'deep') continue
      const h = 3_600_000
      const a = relativePosition(s.body, this.clock.ms - h), b = relativePosition(s.body, this.clock.ms + h)
      c.update(s, this.scaleParams, this.rig.position, sub(b, a), this.real)
    }
    const ring = this.world.states.get(RING_POINT)
    const near = ring && this.mode === 'solar' && len(sub(ring.drawn, this.rig.position)) < ring.radius * 900
    if (ring && near) {
      if (!this.ringField) { this.ringField = new RingField(); this.scene.add(this.ringField.mesh) }
      this.ringField.update(ring, this.rig.position, this.clock.ms, scale(ring.pos, -1))
    }
    if (this.ringField) this.ringField.mesh.visible = !!near
    // A place visited at night gets even light, or there would be nothing to see.
    this.fill += ((state.settings.nightFill || (this.rig.locked && this.mode === 'solar') ? 1 : 0) - this.fill) * (1 - Math.exp(-2.5 * dt))
    this.storm += ((state.lenses.storm ? 1 : 0) - this.storm) * (1 - Math.exp(-1.1 * dt))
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
      if (o === s || o.body.minor || (o !== root && o.parent !== root)) continue
      const d = sub(o.pos, s.pos)
      const along = dot(d, sun)
      if (along <= 0) continue
      const off = Math.sqrt(Math.max(0, dot(d, d) - along * along))
      const r = o.body.radii[0] * 1000
      if (off < R + r + along * sunAngle) found.push({ p: scale(d, 1 / R), r: r / R })
    }
    found.sort((a, b) => b.r - a.r)
    if (found.length > MAX_OCCLUDERS) found.length = MAX_OCCLUDERS
    return { list: found.map((f) => f.p), radius: found.map((f) => f.r), sunAngle, sun, bent: s.body.id === 'moon' && found.length > 0 }
  }

  private updateBodies(state: AppState, now: number) {
    const o = state.settings
    const options: ViewOptions = {
      atmospheres: o.atmospheres, clouds: o.clouds, rings: o.rings, shadows: o.shadows, fill: 0.0035 + this.fill * 0.32, heat: state.lenses.heat, bare: state.lenses.bare, storm: this.storm, ringFade: this.ringField?.mesh.visible ? 0.16 : 1, sphereDetail: this.tier.sphereDetail,
    }
    const ppr = this.pixelsPerRadian * this.renderer.getPixelRatio()
    for (const s of this.world.list) {
      const p = this.screen.get(s.body.id)!
      let view = this.views.get(s.body.id)
      if (this.mode === 'deep' || (this.mode === 'sky' && s.body.id === this.planetarium!.ground)) { if (view) view.group.visible = false; continue }
      if (s.hidden || s.body.kind === 'probe') continue
      const big = p.r > (s.body.minor ? 2.2 : 0.35) || (s.body.look.ring && p.r > 0.1)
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

  private updateSky(state: AppState, now: number, dt: number) {
    const sky = this.sky
    if (!sky) return
    const o = state.settings
    const ratio = this.renderer.getPixelRatio()
    sky.milkyWay.visible = o.milkyWay
    sky.bright.mesh.visible = o.stars
    if (sky.faint) sky.faint.mesh.visible = o.stars && this.rig.camera.fov < 60
    if (sky.deep) sky.deep.mesh.visible = false
    sky.uniforms.unit.value = ratio
    sky.uniforms.limit.value = 6.6 + 2.2 * Math.log10(45 / this.rig.camera.fov)
    sky.uniforms.gain.value = 0.85
    sky.uniforms.glow.value = 0.2
    sky.uniforms.pixel.value = 1 / (this.pixelsPerRadian * ratio)
    const p = this.planetarium, d = this.deep
    const half = Math.tan((this.rig.camera.fov * DEG) / 2)
    const look = { edge: Math.cos(Math.atan(half * Math.hypot(1, this.width / this.height))), now, dt, ratio, limit: this.tier.maxTexture >= 8192 ? 4096 : 2048 }
    sky.tiles.group.visible = o.milkyWay && this.mode !== 'deep'
    if (sky.tiles.group.visible) { const f = this.rig.camera.getWorldDirection(v); sky.tiles.update({ forward: [f.x, -f.z, f.y], edge: look.edge, ppr: this.pixelsPerRadian * ratio, now, dt }, this.tier.skyTiles) } else if (this.mode === 'deep') sky.tiles.clear()
    if (p) {
      const on = this.mode === 'sky'
      for (const m of p.meshes) m.visible = on
      if (this.mode === 'solar') p.backdrop(o, { ppr: this.pixelsPerRadian * ratio, ratio, now, dt })
      if (on) {
        p.light(this.clock.ms, o, this.pixelsPerRadian * ratio, look)
        for (const b of p.batches) this.batchFrame(b)
        const limit = sky.uniforms.limit.value
        if (sky.faint) sky.faint.mesh.visible = o.stars && limit > 5.8
        if (sky.deep) sky.deep.mesh.visible = o.stars && limit > 9
        // Three quarters of a million stars more, fetched when someone first looks closely enough to need them.
        else if (this.tier.faintStars && limit > 8.6) this.addStars('deep')
      }
    }
    if (d) {
      const on = this.mode === 'deep'
      if (on) { if (this.tier.maxTexture >= 8192 && useStore.getState().activeQuality === 'ultra') this.addStars('deep'); d.loadFaint() }
      for (const m of d.meshes) { if (!m.parent) this.scene.add(m); m.visible = on }
      if (on) { sky.bright.mesh.visible = false; if (sky.faint) sky.faint.mesh.visible = false; for (const b of d.batches) this.batchFrame(b); const f = this.rig.camera.getWorldDirection(v); d.light({ ppr: this.pixelsPerRadian * ratio, unit: ratio, forward: [f.x, -f.z, f.y], ...look }, o) }
    }
    sky.trim()
    for (const b of [sky.bright, sky.faint, sky.deep]) if (b) this.batchFrame(b)
    sky.setYear(1970 + this.clock.ms / 31_556_952_000)
  }

  /** Faint reflections of the Sun inside an imagined lens. They fade behind any world and when the Sun fills the view. */
  private lens(g: CanvasRenderingContext2D, state: AppState, dt: number) {
    const p = this.screen.get('sun')
    const inside = p && p.visible && p.x > 0 && p.x < this.width && p.y > 0 && p.y < this.height
    let want = state.settings.lensEffects && inside && this.mode !== 'deep' ? 1 : 0
    if (want && p) {
      if (this.mode === 'sky') want = this.planetarium!.sunAlt > -0.3 || !state.settings.ground ? this.planetarium!.showing : 0
      for (const [id, q] of this.screen) if (id !== 'sun' && q.visible && q.r > 2 && q.distance < p.distance && Math.hypot(q.x - p.x, q.y - p.y) < q.r) { want = 0; break }
      // A Sun reduced to a dot has too little light to scatter.
      want *= Math.min(1, p.r / 9) / (1 + (p.r / 60) ** 2)
    }
    this.flare += (want - this.flare) * (1 - Math.exp(-9 * dt))
    if (this.flare > 0.01 && p) drawFlare(g, p.x, p.y, this.width, this.height, this.flare)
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
    if (this.mode === 'sky') this.planetarium!.drawLines(batch, o, ratio, state.selected)
    if (this.mode === 'deep') this.deep!.drawLines(batch, ratio, o)
    if (this.mode !== 'solar') { batch.end(); return }
    const heavens = o.figures ? skyData() : null
    if (heavens) for (const f of (this.figures ??= figureLines(heavens))) batch.add(f.a.x, f.a.y, f.a.z, 0.22, f.b.x, f.b.y, f.b.z, 0.22, 0.32, 0.52, 0.64, 0.35 * ratio)
    const focus = this.world.get(this.rig.target)
    const system = focus.parent ?? focus
    // Planet orbits recede while a planet fills the view.
    const close = system.body.kind === 'star' ? 0 : Math.min(1, (this.screen.get(system.body.id)?.r ?? 0) / (this.height * 0.12))
    for (const s of this.world.list) {
      const kind = s.body.kind
      if (kind === 'star' || kind === 'probe' || s.hidden || s.held || (s.body.minor && s.body.id !== state.selected) || s.body.id === RING_POINT) continue
      const isSelected = s.body.id === state.selected
      const on = kind === 'moon' ? o.moonOrbits : kind === 'planet' || kind === 'dwarf' ? o.planetOrbits : o.smallOrbits
      if (!on && !isSelected) continue
      let alpha = 0.62
      if (kind === 'moon') {
        if (system.body.kind !== 'star' && s.parent !== system && !isSelected) continue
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
    const selected = state.selected ? this.world.states.get(state.selected.split('/')[0]) ?? null : null
    this.guides.draw(batch, {
      world: this.world, scale: this.scaleParams, camera: this.rig.position, ratio, settings: o, target: focus, selected, measure: state.measure, event: state.event, ms: this.clock.ms,
      project: (rel) => this.toScreen(rel), radiusOnScreen: (id) => { const p = this.screen.get(id); return p?.visible ? p.r : 0 },
    })
    batch.end()
  }

  private marks(state: AppState): Mark[] {
    const o = state.settings
    if (this.mode === 'deep') return this.deep!.marks(o, state.selected, this.toView, this.pixelsPerRadian)
    if (this.mode === 'sky') return this.planetarium!.marks(o, state.selected, this.toView, this.skyBodies(state))
    const out: Mark[] = []
    const target = this.world.get(this.rig.target), system = target.parent ?? target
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
        if (system.body.kind !== 'star' && s.parent !== system) continue
        const from = s.body.minor ? 120 : s.body.radii[0] > 180 ? 40 : 230
        alpha = Math.min(1, Math.max(0, (reach - from) / 50)) * (px < 14 ? 0 : 1) * (s.body.minor && this.hovered !== s.body.id ? 0.42 : 1)
      }
      if (alpha <= 0.02) continue
      // Hidden behind a nearer body.
      if (discs.some((d) => d.s !== s && d.p.distance < p.distance && Math.hypot(d.p.x - p.x, d.p.y - p.y) < d.p.r)) continue
      if (s.body.id === RING_POINT) continue
      const named = s.body.minor ? false : kind === 'moon' ? o.moonNames : kind === 'asteroid' || kind === 'comet' || kind === 'probe' ? o.smallNames : o.planetNames
      const show = named || selected || this.hovered === s.body.id
      const fill = p.r > this.height * 0.3 && !selected
      out.push({
        id: s.body.id, text: show && !fill ? s.body.name : '', x: p.x, y: p.y, r: p.r, color: s.body.look.color, alpha, selected, dot: p.r < 1.6,
        sub: show && !fill && o.distances && kind !== 'star' ? (s.parent ? km(len(s.rel)) : distance(len(s.pos))) : undefined,
        priority: selected ? 1e9 : kind === 'star' ? 1e8 : (kind === 'moon' ? 0 : 1e6) + s.body.radii[0], size: kind === 'moon' ? 12 : 13,
      })
    }
    this.placeMarks(state, out)
    if (o.figures) for (const c of skyData()?.constellations ?? []) {
      const p = c.rank <= 2 ? this.toScreen(skyDirection(...c.at)) : null
      if (p) out.push({ id: `con:${c.id}`, text: c.name, x: p.x, y: p.y, r: 0, color: '#9cc7da', tint: 'ice', alpha: 0.5, selected: false, dot: false, passive: true, priority: -10, size: 12, anchor: 'center' })
    }
    const back = o.deepSky && this.planetarium
    if (back) for (const m of back.backdropMarks(o, state.selected, this.hovered, this.toView)) if (!discs.some((d) => Math.hypot(d.p.x - m.x, d.p.y - m.y) < d.p.r)) out.push(m)
    out.push(...this.guides.marks)
    return out
  }

  /** Names for the Sun, Moon and planets as the observer sees them. */
  private skyBodies(state: AppState): Mark[] {
    const p = this.planetarium!, o = state.settings, limit = this.sky!.uniforms.limit.value
    const discs = this.world.list.filter((s) => s.body.id !== p.ground && this.screen.get(s.body.id)!.visible && this.screen.get(s.body.id)!.r > 4)
    const out: Mark[] = []
    for (const s of this.world.list) {
      const q = this.screen.get(s.body.id)!, id = s.body.id, kind = s.body.kind
      if (!q.visible || id === p.ground) continue
      const chosen = id === state.selected || id === this.hovered
      const major = kind === 'star' || kind === 'planet' || s.parent?.body.id === p.ground || (s.parent && this.world.get(p.ground).parent === s.parent && s.body.radii[0] > 400)
      let show = chosen || (major && o.planetNames && (p.magnitudeOf(id) ?? 0) < limit + 1.5)
      if (!show && kind === 'moon' && !s.body.minor && o.moonNames) show = (len(sub(s.drawn, s.parent!.drawn)) / q.distance) * this.pixelsPerRadian > (s.body.radii[0] > 180 ? 34 : 200)
      if (!show || discs.some((d) => d !== s && this.screen.get(d.body.id)!.distance < q.distance && Math.hypot(this.screen.get(d.body.id)!.x - q.x, this.screen.get(d.body.id)!.y - q.y) < this.screen.get(d.body.id)!.r)) continue
      out.push({ id, text: q.r > this.height * 0.3 && !chosen ? '' : s.body.name, x: q.x, y: q.y, r: q.r, color: s.body.look.color, alpha: 1, selected: id === state.selected, dot: kind !== 'star' && !p.magnitudeOf(id) && q.r < 1.6, priority: kind === 'star' ? 1e8 : (kind === 'moon' ? 0 : 1e6) + s.body.radii[0], size: kind === 'moon' && !major ? 12 : 13 })
    }
    return out
  }

  /** Named places on the body being viewed, once it is large enough to tell them apart. */
  private placeMarks(state: AppState, out: Mark[]) {
    const s = this.world.get(this.rig.target)
    const p = this.screen.get(s.body.id)
    if (!p || p.r < this.height * 0.16) return
    for (const f of featuresOf(s.body.id)) {
      const selected = state.selected === f.id
      if (!state.settings.placeNames && !selected) continue
      const at = this.surfacePoint(s, f.lat, f.lon)
      const rel = sub(at, this.rig.position)
      const normal = sub(at, s.drawn)
      const facing = -dot(norm(rel), norm(normal))
      if (facing < 0.12) continue
      const q = this.toScreen(rel)
      if (!q) continue
      out.push({ id: f.id, text: f.name, x: q.x, y: q.y, r: 0, color: '#eceae4', alpha: Math.min(1, (facing - 0.12) * 4), selected, dot: true, priority: selected ? 1e9 : -1, size: 12, anchor: 'right' })
    }
  }

  /** Drawn position of a surface point, scene units. */
  surfacePoint(s: BodyState, lat: number, lon: number): Vec3 {
    const [a, b, c] = s.body.radii, o = s.orientation, k = s.radius / a
    const x = Math.cos(lat * DEG) * Math.cos(lon * DEG), y = Math.cos(lat * DEG) * Math.sin(lon * DEG), z = Math.sin(lat * DEG)
    return add(s.drawn, add(add(scale(o.x, x * a * k), scale(o.y, y * b * k)), scale(o.z, z * c * k)))
  }

  /** Pixels for a point given relative to the camera in ecliptic axes, or null when behind it. */
  toScreen(rel: Vec3) { toThree(rel, v); return this.projectScene(v) }
  private readonly toView = (rel: Vec3) => this.toScreen(rel)

  private projectScene(w: Vector3) {
    w.applyMatrix4(this.rig.camera.matrixWorldInverse)
    if (w.z >= 0) return null
    w.applyMatrix4(this.rig.camera.projectionMatrix)
    return { x: (w.x * 0.5 + 0.5) * this.width, y: (0.5 - w.y * 0.5) * this.height }
  }

  /** The body under a point, with a generous reach for small targets. */
  pick(x: number, y: number, touch = false): string | null {
    if (this.mode === 'deep') return this.overlay.hit(x, y) ?? this.deep!.pick(x, y, touch ? 26 : 11, this.toView, this.pixelsPerRadian)
    let best: string | null = null, bestScore = Infinity
    const slack = touch ? 26 : 13
    for (const s of this.world.list) {
      const p = this.screen.get(s.body.id)
      if (!p?.visible) continue
      if (this.mode === 'sky') { const a = this.planetarium!.altAzOf(s.body.id); if (!a || (a.alt < 0 && useStore.getState().settings.ground)) continue }
      if (s.body.kind === 'moon' && p.r < 2) {
        const parent = this.screen.get(s.parent!.body.id)!
        if (Math.hypot(p.x - parent.x, p.y - parent.y) < Math.max(14, parent.r)) continue
      }
      const d = Math.hypot(p.x - x, p.y - y)
      if (d > Math.max(p.r, slack)) continue
      const score = d <= p.r ? p.distance * 1e-9 - 1 / (1 + p.distance) : d
      if (score < bestScore) { best = s.body.id; bestScore = score }
    }
    if (this.mode === 'sky') return best ?? this.overlay.hit(x, y) ?? this.planetarium!.pick(x, y, slack, useStore.getState().settings, this.toView)
    if (!best || best === 'sun') best = this.overlay.hit(x, y) ?? best
    // Labels of places win over the ground they sit on.
    else { const label = this.overlay.hit(x, y); if (label?.startsWith(`${best}/`)) best = label }
    return best ?? this.cloud?.pick(x, y, touch ? 16 : 8, (w) => this.projectScene(w))?.id ?? (useStore.getState().settings.deepSky ? this.planetarium?.pickBackdrop(x, y, this.toView) ?? null : null)
  }

  get stats() { return { frameMs: this.governor.average, resolution: this.governor.scale, textureBytes: this.textures.bytes, views: this.views.size, lines: this.lines.count, meshes: (this.scene.children as Mesh[]).length } }

  dispose() {
    this.running = false
    this.stop.forEach((f) => f())
    this.input?.dispose()
    void this.renderer?.setAnimationLoop(null)
    for (const view of this.views.values()) view.dispose()
    this.dropPipelines()
    this.renderer?.dispose()
    this.host.replaceChildren()
  }
}
