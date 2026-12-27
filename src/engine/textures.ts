import {
  ClampToEdgeWrapping, DataTexture, ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping,
  SRGBColorSpace, Texture, type WebGPURenderer,
} from 'three/webgpu'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import manifest from '../data/generated/textures.json' with { type: 'json' }

export const TEXTURES = manifest as Record<string, { sizes: number[]; unmapped?: number; mono?: boolean }>
/** Maps that hold measurements rather than colours. */
const DATA_MAPS = /-normal$|-ocean$/
const BASE = import.meta.env.BASE_URL

const bytesOf = (t: Texture, size: number) => { const i = t.image as { width: number; height: number }; return (size === 8192 ? size * (size / 2) : i.width * i.height * 4) * 1.33 }
const pixel = (rgba: number[]) => new DataTexture(new Uint8Array(rgba), 1, 1, RGBAFormat)

interface Entry { texture: Texture; size: number; used: number; bytes: number }

/**
 * Loads maps small first, then sharper ones only for bodies that fill enough of the screen, and
 * frees the sharp ones again once nothing has used them for a while.
 */
export class TextureStore {
  /** Stand-ins until a map arrives. They carry the final sampler settings, which are fixed at first use. */
  readonly blank: Texture
  readonly flat: Texture
  readonly clear: Texture
  readonly clearStrip: Texture
  /** Stands in for a photograph, which clamps at its edges where maps wrap around. */
  readonly dark: Texture
  private readonly cache = new Map<string, Entry>()
  private readonly pending = new Map<string, Promise<Texture | null>>()
  private readonly bitmaps = new ImageBitmapLoader()
  private readonly ktx: KTX2Loader
  private readonly anisotropy: number
  maxSize = 4096
  /** Graphics memory the maps may fill before idle ones are let go, bytes. */
  budget = 512e6
  pendingCount = 0
  onProgress: (() => void) | null = null

  constructor(renderer: WebGPURenderer) {
    this.bitmaps.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    this.ktx = new KTX2Loader().setTranscoderPath(`${BASE}basis/`).setWorkerLimit(2)
    this.ktx.detectSupport(renderer)
    this.anisotropy = Math.min(8, renderer.getMaxAnisotropy())
    this.blank = this.finish(pixel([150, 146, 140, 255]), '', false)
    this.flat = this.finish(pixel([128, 128, 255, 255]), '-normal', false)
    this.clear = this.finish(pixel([0, 0, 0, 0]), '', false)
    this.clearStrip = this.finish(pixel([0, 0, 0, 0]), '', false)
    this.clearStrip.wrapS = ClampToEdgeWrapping
    this.dark = this.finish(pixel([0, 0, 0, 255]), 'photo/', false)
  }

  /** Lets go of a map that a sharper one has replaced. */
  release(name: string, size: number) { const key = `${size}/${name}`, e = this.cache.get(key); if (e) this.free(key, e) }

  /** Smallest shipped size that covers `wanted` pixels around the equator. */
  sizeFor(name: string, wanted: number): number {
    const sizes = (TEXTURES[name]?.sizes ?? [2048]).filter((s) => s <= this.maxSize)
    if (sizes.length === 0) return 2048
    return sizes.find((s) => s >= wanted) ?? sizes[sizes.length - 1]
  }

  /** The best map already in memory, up to `size`. */
  peek(name: string, size: number, now: number): Entry | undefined {
    for (const s of [8192, 4096, 2048, 1024, 512]) {
      if (s > size) continue
      const e = this.cache.get(`${s}/${name}`)
      if (e) { e.used = now; return e }
    }
    return undefined
  }

  /** `keep` is for maps that stay on screen without being asked for again, such as the sky. */
  request(name: string, size: number, keep = false): Promise<Texture | null> {
    const key = `${size}/${name}`
    const have = this.cache.get(key)
    if (have) return Promise.resolve(have.texture)
    let p = this.pending.get(key)
    if (!p) {
      this.pendingCount++
      p = this.load(name, size)
        .then((texture) => {
          this.cache.set(key, { texture, size, used: keep ? Infinity : performance.now(), bytes: bytesOf(texture, size) })
          return texture
        })
        // A dropped connection should not leave a world blank for good, so it may be asked for again.
        .catch(() => { setTimeout(() => this.pending.delete(key), 6000); return null })
        .finally(() => { this.pendingCount--; this.onProgress?.() })
      this.pending.set(key, p)
    }
    return p
  }

  private async load(name: string, size: number): Promise<Texture> {
    if (name.startsWith('photo/')) return this.finish(new Texture(await this.bitmaps.loadAsync(`${BASE}photos/${name.slice(6)}-${size}.webp`)), name, true)
    const folder = `${BASE}textures/${size / 1024}k/${name}`
    if (size === 8192) return this.finish(await this.ktx.loadAsync(`${folder}.ktx2`), name, false)
    return this.finish(new Texture(await this.bitmaps.loadAsync(`${folder}.webp`)), name, true)
  }

  /** One picture outside the size folders, such as the sheet of small photographs. */
  async sheet(path: string): Promise<Texture> { return this.finish(new Texture(await this.bitmaps.loadAsync(`${BASE}${path}`)), 'photo/', true) }

  async strip(name: string): Promise<Texture> {
    const t = this.finish(new Texture(await this.bitmaps.loadAsync(`${BASE}textures/${name}.webp`)), name, true)
    t.wrapS = ClampToEdgeWrapping
    return t
  }

  private finish(t: Texture, name: string, mips: boolean): Texture {
    t.colorSpace = DATA_MAPS.test(name) ? NoColorSpace : SRGBColorSpace
    t.flipY = false
    t.wrapS = name.startsWith('photo/') ? ClampToEdgeWrapping : RepeatWrapping
    t.wrapT = ClampToEdgeWrapping
    t.magFilter = LinearFilter
    t.minFilter = LinearMipmapLinearFilter
    t.generateMipmaps = mips
    t.anisotropy = this.anisotropy
    t.needsUpdate = true
    return t
  }

  /** Frees sharp maps unused for `idleMs`. The 2K set stays so revisits are instant, until memory runs short. The small set of maps always stays. */
  sweep(now: number, idleMs = 20_000) {
    const idle = [...this.cache].filter(([, e]) => now - e.used >= idleMs).sort((a, b) => a[1].used - b[1].used)
    for (const [key, e] of idle) if (e.size > 2048) this.free(key, e)
    let total = this.bytes
    for (const [key, e] of idle) {
      if (total <= this.budget) break
      if (e.size === 2048 || key.includes('/photo/')) { this.free(key, e); total -= e.bytes }
    }
  }

  private free(key: string, e: Entry) {
    ;(e.texture.image as ImageBitmap | undefined)?.close?.()
    e.texture.dispose()
    this.cache.delete(key)
    this.pending.delete(key)
  }

  get bytes() { let n = 0; for (const e of this.cache.values()) n += e.bytes; return n }
}
