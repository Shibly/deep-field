import type { Body } from '../data/types.ts'

interface Pixels { w: number; h: number; data: Uint8ClampedArray }
const maps = new Map<string, Promise<Pixels | null>>()

function pixels(url: string, w: number, h: number): Promise<Pixels | null> {
  let p = maps.get(url)
  if (!p) {
    p = (async () => {
      const r = await fetch(url)
      if (!r.ok) return null
      const bmp = await createImageBitmap(await r.blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' })
      const g = new OffscreenCanvas(w, h).getContext('2d')!
      g.drawImage(bmp, 0, 0); bmp.close()
      return { w, h, data: g.getImageData(0, 0, w, h).data }
    })().catch(() => null)
    maps.set(url, p)
  }
  return p
}

const base = import.meta.env.BASE_URL
export const globeMap = (b: Body) => (b.look.texture && b.look.style !== 'sun' ? pixels(`${base}textures/2k/${b.look.texture}.webp`, 720, 360) : Promise.resolve(null))
export const ringMap = () => pixels(`${base}textures/saturn-ring.webp`, 512, 1)

/** A still portrait of a body, seen from its equator with its axis leaning by `tilt`, lit from the upper left. */
export function drawGlobe(g: CanvasRenderingContext2D, b: Body, map: Pixels | null, ring: Pixels | null, cx: number, cy: number, r: number, tilt: number) {
  const n = Math.max(1, Math.ceil(r * 2)), flat = b.radii[2] / b.radii[0]
  const img = new ImageData(n, n), out = img.data
  const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(b.look.color.slice(i, i + 2), 16))
  const c = Math.cos(tilt), s = Math.sin(tilt), sun = b.look.style === 'sun'
  const L = [-0.52, 0.42, 0.744]
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const px = (i + 0.5) / r - 1, py = 1 - (j + 0.5) / r
      // Lean the axis to the right, then undo the flattening.
      const x = px * c - py * s, y = (px * s + py * c) / flat
      const d = x * x + y * y
      if (d > 1.05) continue
      const z = Math.sqrt(Math.max(0, 1 - d)), k = (j * n + i) * 4
      let R = cr, G = cg, B = cb
      if (map) {
        const u = (((Math.atan2(x, z) / (2 * Math.PI) + 0.62) % 1) + 1) % 1, v = Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI
        const m = (Math.min(map.h - 1, Math.floor(v * map.h)) * map.w + Math.floor(u * map.w)) * 4
        R = map.data[m]; G = map.data[m + 1]; B = map.data[m + 2]
      }
      const lit = sun ? 1.1 - 0.5 * (1 - z) : 0.05 + 1.08 * Math.max(0, px * L[0] + py * L[1] + Math.sqrt(Math.max(0, 1 - px * px - py * py)) * L[2]) ** 0.8
      out[k] = R * lit; out[k + 1] = G * lit; out[k + 2] = B * lit
      out[k + 3] = 255 * Math.min(1, Math.max(0, (1 - Math.sqrt(d)) * r + 0.5))
    }
  }
  const disc = new OffscreenCanvas(n, n)
  disc.getContext('2d')!.putImageData(img, 0, 0)
  const rings = (front: boolean) => {
    if (!ring || b.id !== 'saturn') return
    const inner = 74_500 / b.radii[0], outer = 140_220 / b.radii[0]
    g.save()
    g.translate(cx, cy); g.rotate(tilt); g.scale(1, 0.3)
    for (let q = 0; q < 170; q++) {
      const f = q / 170, m = Math.floor(f * ring.w) * 4
      g.beginPath(); g.arc(0, 0, r * (inner + (outer - inner) * f), front ? 0 : Math.PI, front ? Math.PI : 2 * Math.PI)
      g.lineWidth = Math.max(0.6, (r * (outer - inner)) / 150)
      g.strokeStyle = `rgba(${ring.data[m]},${ring.data[m + 1]},${ring.data[m + 2]},${(ring.data[m + 3] / 255) * 0.95})`
      g.stroke()
    }
    g.restore()
  }
  rings(false)
  g.drawImage(disc, cx - r, cy - r, r * 2, r * 2)
  rings(true)
}
