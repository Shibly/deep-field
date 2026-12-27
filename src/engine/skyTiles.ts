import { AddEquation, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CustomBlending, DoubleSide, Group, ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, Mesh, NodeMaterial, OneMinusSrcAlphaFactor, SRGBColorSpace, SrcAlphaFactor, Texture } from 'three/webgpu'
import { DEG, type Vec3, add, cross, dot, eqToEcl, fromRaDec, scale } from '../ephemeris/vec.ts'
import { type N, t } from './shading.ts'

/** Directions of the galactic centre, of rotation and of the north pole, J2000 ecliptic axes. */
export const GX = eqToEcl(fromRaDec(266.405 * DEG, -28.936 * DEG)), GZ = eqToEcl(fromRaDec(192.8595 * DEG, 27.1283 * DEG)), GY = cross(GZ, GX)
export const galactic = (l: number, b: number): Vec3 => add(add(scale(GX, Math.cos(b) * Math.cos(l)), scale(GY, Math.cos(b) * Math.sin(l))), scale(GZ, Math.sin(b)))

/** The band reaches this far from the galactic plane. See tools/build-sky.ts. */
const HALF = 22.5 * DEG
/** Tiles around the sky at the soft and the sharp level, and rows across the band. */
export const LEVELS = [{ cols: 16, rows: 2 }, { cols: 32, rows: 4 }] as const
const PIXELS = 1024
const GRID = 12

interface Tile { key: string; level: number; col: number; row: number; mid: Vec3; /** Cosine and angle from the middle to a corner. */ reach: number }
interface Live { mesh: Mesh; texture: Texture; fade: { value: number }; used: number }

/** The tiles of one level that a view cone touches, nearest its middle first. `edge` is the angle from the middle of the view to its corner. */
export function tilesInView(level: number, forward: Vec3, edge: number): Tile[] {
  const { cols, rows } = LEVELS[level], w = (2 * Math.PI) / cols, h = (2 * HALF) / rows, out: (Tile & { off: number })[] = []
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const mid = galactic(Math.PI - (col + 0.5) * w, HALF - (row + 0.5) * h), reach = Math.hypot(w, h) / 2
    const off = Math.acos(Math.max(-1, Math.min(1, dot(mid, forward))))
    if (off < edge + reach) out.push({ key: `${level}-${row}-${col}`, level, col, row, mid, reach, off })
  }
  return out.sort((a, b) => a.off - b.off)
}

/**
 * The Milky Way at up to eight times the sharpness of the whole-sky map, as tiles along the galactic plane. Only those
 * in view are fetched, the ones in the middle first, and each fades in over the map once it is there.
 */
export class SkyTiles {
  readonly group = new Group()
  private readonly live = new Map<string, Live>()
  private readonly wanted = new Set<string>()
  private loading = 0
  private readonly failed = new Map<string, number>()
  private readonly loader = new ImageBitmapLoader()
  private readonly light: (map: N, uv: N, texels: number) => N
  private readonly radius: number
  /** Most tiles kept, about 5.6 MB of graphics memory each. */
  keep = 40
  onChange: (() => void) | null = null

  /** `light` turns a stored colour into light, the same way for the tiles as for the map beneath. */
  constructor(radius: number, light: (map: N, uv: N, texels: number) => N) {
    this.radius = radius; this.light = light
    this.loader.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    this.group.frustumCulled = false
  }

  get bytes() { return this.live.size * PIXELS * PIXELS * 4 * 1.33 }

  /** `ppr` is device pixels per radian; `levels` how many of the levels the device should use. */
  update(v: { forward: Vec3; edge: number; ppr: number; now: number; dt: number }, levels: number) {
    const angle = Math.acos(v.edge), want: Tile[] = []
    for (let i = 0; i < Math.min(levels, LEVELS.length); i++) {
      // A level is worth fetching once the one below it would be stretched on screen.
      const below = i === 0 ? 4096 : LEVELS[i - 1].cols * PIXELS
      if (v.ppr > (below / (2 * Math.PI)) * 0.95) want.push(...tilesInView(i, v.forward, angle))
    }
    this.wanted.clear()
    for (const x of want.slice(0, this.keep)) this.wanted.add(x.key)
    for (const x of want.slice(0, this.keep)) {
      const tile = this.live.get(x.key)
      if (tile) tile.used = v.now
      else if (this.loading < 4 && v.now - (this.failed.get(x.key) ?? -Infinity) > 8000) void this.fetch(x, v.now)
    }
    for (const [key, x] of this.live) { x.mesh.visible = this.wanted.has(key); if (x.mesh.visible) x.fade.value = Math.min(1, x.fade.value + v.dt / 0.5) }
    if (this.live.size > this.keep) {
      const old = [...this.live].filter(([k]) => !this.wanted.has(k)).sort((a, b) => a[1].used - b[1].used)
      for (const [key] of old.slice(0, this.live.size - this.keep)) this.drop(key)
    }
  }

  private async fetch(x: Tile, now: number) {
    this.loading++
    this.failed.set(x.key, Infinity)
    try {
      const texture = new Texture(await this.loader.loadAsync(`${import.meta.env.BASE_URL}textures/band/${x.key}.avif`))
      texture.colorSpace = SRGBColorSpace; texture.flipY = false; texture.wrapS = texture.wrapT = ClampToEdgeWrapping
      texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter; texture.generateMipmaps = true; texture.anisotropy = 4; texture.needsUpdate = true
      const fade = t.uniform(0) as { value: number }
      const mesh = new Mesh(this.patch(x), this.material(texture, fade, (LEVELS[x.level].cols * PIXELS) / (2 * Math.PI)))
      mesh.frustumCulled = false; mesh.renderOrder = -199 + x.level; mesh.matrixAutoUpdate = false; mesh.visible = false
      this.live.set(x.key, { mesh, texture, fade, used: now })
      this.group.add(mesh)
      this.failed.delete(x.key)
    } catch { this.failed.set(x.key, now) } finally { this.loading--; this.onChange?.() }
  }

  private material(texture: Texture, fade: N, texels: number) {
    const m = new NodeMaterial()
    const uv = t.attribute('uv', 'vec2')
    // The band melts into the softer map at its rim, where the attribute falls to nothing.
    m.colorNode = t.vec4(this.light(t.texture(texture), uv, texels), t.varying(t.attribute('rim', 'float')).mul(fade))
    // Blended, yet drawn with the solid things: the renderer puts everything marked transparent after the planets, and
    // the sky belongs behind them.
    m.blending = CustomBlending; m.blendSrc = SrcAlphaFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendEquation = AddEquation
    m.depthTest = false; m.depthWrite = false; m.side = DoubleSide
    return m
  }

  private patch(x: Tile): BufferGeometry {
    const { cols, rows } = LEVELS[x.level], n = GRID + 1
    const at = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), rim = new Float32Array(n * n), index: number[] = []
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, u = i / GRID, v = j / GRID
      const l = Math.PI - ((x.col + u) / cols) * 2 * Math.PI, b = HALF - ((x.row + v) / rows) * 2 * HALF, d = galactic(l, b)
      at.set([d[0] * this.radius, d[2] * this.radius, -d[1] * this.radius], k * 3)
      // Half a pixel in from the edge, so neighbours meet without a seam.
      uv.set([(0.5 + u * (PIXELS - 1)) / PIXELS, (0.5 + v * (PIXELS - 1)) / PIXELS], k * 2)
      const e = Math.min(1, (HALF - Math.abs(b)) / (5 * DEG)); rim[k] = e * e * (3 - 2 * e)
      if (i < GRID && j < GRID) index.push(k, k + 1, k + n, k + n, k + 1, k + n + 1)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('rim', new BufferAttribute(rim, 1)); g.setIndex(index)
    return g
  }

  private drop(key: string) {
    const x = this.live.get(key)
    if (!x) return
    this.live.delete(key); this.group.remove(x.mesh)
    x.mesh.geometry.dispose(); (x.mesh.material as NodeMaterial).dispose(); (x.texture.image as ImageBitmap).close?.(); x.texture.dispose()
  }
  /** Lets every tile go, for when the view no longer needs them. */
  clear() { for (const key of [...this.live.keys()]) this.drop(key); this.wanted.clear() }
}
