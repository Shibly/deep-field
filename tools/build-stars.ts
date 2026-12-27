/**
 * Packs the faint stars, down to magnitude 11, from AT-HYG: Tycho-2 and Gaia DR3 brightness, colour and distance.
 * Stars already listed in public/data/stars.json are left out. Run it after tools/build-data.ts.
 *
 * Source: https://codeberg.org/astronexus/athyg  data/athyg_40.csv.gz   (CC BY-SA 4.0)
 * Usage: node tools/build-stars.ts <athyg_40.csv.gz>
 *
 * Each star takes ten bytes, brightest first, so the app can stop reading once stars are too faint to show:
 *   u24 right ascension, u24 declination, u8 magnitude x 20 above 0, u8 colour x 80 from -0.5, u16 distance
 * Distance is 0 when unknown, else 1 + 65534 * log10(parsecs) / 5.
 */
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'

const LIMIT = 11, SPLIT = 9
const out = (f: string) => fileURLToPath(new URL(`../public/data/${f}`, import.meta.url))
const known = JSON.parse(readFileSync(out('stars.json'), 'utf8')).rows as (number | null)[][]
const hips = new Set(known.map((r) => r[7]).filter(Boolean))
// The few listed stars without a Hipparcos number are matched by place.
const cell = (ra: number, dec: number) => `${Math.round(ra * Math.cos((dec * Math.PI) / 180) * 50)}:${Math.round(dec * 50)}`
const places = new Set(known.filter((r) => !r[7]).flatMap((r) => [-0.01, 0, 0.01].flatMap((a) => [-0.01, 0, 0.01].map((d) => cell(r[0]! + a, r[1]! + d)))))

interface S { ra: number; dec: number; mag: number; ci: number; dist: number }
const stars: S[] = []
let at: Record<string, number> | null = null
for await (const line of createInterface({ input: createReadStream(process.argv[2]).pipe(createGunzip()) })) {
  const c = line.split(',')
  if (!at) { at = Object.fromEntries(c.map((k, i) => [k, i])); continue }
  const mag = Number(c[at.mag])
  if (!c[at.mag] || mag > LIMIT || mag < -2 || c[at.proper] === 'Sol') continue
  const ra = Number(c[at.ra]) * 15, dec = Number(c[at.dec])
  if (!Number.isFinite(ra) || !Number.isFinite(dec) || Math.abs(dec) > 90) throw new Error(`bad position: ${line}`)
  if ((c[at.hip] && hips.has(Number(c[at.hip]))) || (mag < 7 && places.has(cell(ra, dec)))) continue
  const dist = Number(c[at.dist])
  stars.push({ ra, dec, mag, ci: c[at.ci] ? Number(c[at.ci]) : 0.6, dist: c[at.dist] && dist > 1 && dist < 99_999 ? dist : 0 })
}
stars.sort((a, b) => a.mag - b.mag)
const pack = (list: S[], file: string) => {
  const v = new DataView(new ArrayBuffer(list.length * 10))
  const u24 = (o: number, x: number) => { v.setUint16(o, x & 0xffff, true); v.setUint8(o + 2, x >> 16) }
  const clip = (x: number, top: number) => Math.max(0, Math.min(top, Math.round(x)))
  list.forEach((s, i) => {
    const o = i * 10
    u24(o, clip((s.ra / 360) * 0xffffff, 0xffffff)); u24(o + 3, clip(((s.dec + 90) / 180) * 0xffffff, 0xffffff))
    v.setUint8(o + 6, clip(s.mag * 20, 255)); v.setUint8(o + 7, clip((s.ci + 0.5) * 80, 255))
    v.setUint16(o + 8, s.dist ? 1 + clip((65534 * Math.log10(s.dist)) / 5, 65534) : 0, true)
  })
  writeFileSync(out(file), Buffer.from(v.buffer))
  console.log(file, list.length, 'stars', (v.byteLength / 1e6).toFixed(1), 'MB', `${((100 * list.filter((s) => s.dist).length) / list.length).toFixed(1)}% with distances`)
}
const k = stars.findIndex((s) => s.mag > SPLIT)
pack(stars.slice(0, k), 'stars-faint.bin')
pack(stars.slice(k), 'stars-deep.bin')
