import { OBLIQUITY } from '../ephemeris/vec.ts'
import { dataFile } from './vault.ts'

/** Ten bytes per star, brightest first: see tools/build-stars.ts, which writes them. */
const ROW = 10
const C = Math.cos(OBLIQUITY), S = Math.sin(OBLIQUITY)

export interface PackedStars {
  count: number
  /** Unit directions in scene axes: ecliptic x, north, and minus y. */
  dirs: Float32Array
  mag: Float32Array
  /** Colour index from -0.5 to 2.69 in steps of 1/80. */
  colour: Uint8Array
  /** Parsecs, or 0 where unknown. */
  dist: Float32Array
}

export function unpackStars(buf: ArrayBuffer): PackedStars {
  const v = new DataView(buf), count = Math.floor(buf.byteLength / ROW)
  const dirs = new Float32Array(count * 3), mag = new Float32Array(count), colour = new Uint8Array(count), dist = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const o = i * ROW
    const ra = ((v.getUint16(o, true) | (v.getUint8(o + 2) << 16)) / 0xffffff) * 2 * Math.PI
    const dec = ((v.getUint16(o + 3, true) | (v.getUint8(o + 5) << 16)) / 0xffffff - 0.5) * Math.PI
    const c = Math.cos(dec), y = c * Math.sin(ra), z = Math.sin(dec)
    dirs[i * 3] = c * Math.cos(ra); dirs[i * 3 + 1] = z * C - y * S; dirs[i * 3 + 2] = -(y * C + z * S)
    mag[i] = v.getUint8(o + 6) / 20; colour[i] = v.getUint8(o + 7)
    const d = v.getUint16(o + 8, true)
    dist[i] = d ? 10 ** (((d - 1) / 65534) * 5) : 0
  }
  return { count, dirs, mag, colour, dist }
}

export const colourIndex = (byte: number) => byte / 80 - 0.5

/** How many of a list sorted from bright to faint are brighter than a limit. */
export function brighterThan(mag: Float32Array, limit: number): number {
  let a = 0, b = mag.length
  while (a < b) { const m = (a + b) >> 1; if (mag[m] <= limit) a = m + 1; else b = m }
  return a
}

/** `faint` runs from the limit of the eye to magnitude 9, `deep` on to 11. */
export const loadStars = async (which: 'faint' | 'deep') => unpackStars(await dataFile<ArrayBuffer>(`stars-${which}.bin`, 'arrayBuffer'))
