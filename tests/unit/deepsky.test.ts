import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CELLS, type Photo, photoSize, photoSlug } from '../../src/data/photos.ts'
import { parseSky, skyDirection } from '../../src/data/skydata.ts'
import { brighterThan, unpackStars } from '../../src/data/starfile.ts'
import { unpackGalaxies } from '../../src/engine/web.ts'

const json = (n: string) => JSON.parse(readFileSync(`public/data/${n}.json`, 'utf8'))
const bin = (n: string) => { const b = readFileSync(`public/data/${n}.bin`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }
const sky = parseSky(json('stars').rows, [...json('dso').rows, ...json('dso-more').rows], json('constellations').constellations ?? json('constellations').items)
const book = json('photos') as Record<string, Photo>
const DEG = Math.PI / 180
/** Angle in degrees between two directions of the sky given as right ascension and declination. */
const apart = (a: [number, number], b: [number, number]) => { const p = skyDirection(...a), q = skyDirection(...b); return 2 * Math.asin(Math.min(1, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 2)) / DEG }

describe('faint stars', () => {
  for (const [name, count, from, to] of [['stars-faint', 111_705, 0, 9.05], ['stars-deep', 752_526, 8.95, 11.05]] as const) it(`${name} unpacks into unit directions, brightest first`, () => {
    const s = unpackStars(bin(name))
    expect(s.count).toBe(count)
    let sorted = true, unit = true
    for (let i = 0; i < s.count; i++) {
      if (i && s.mag[i] < s.mag[i - 1]) sorted = false
      if (Math.abs(Math.hypot(s.dirs[i * 3], s.dirs[i * 3 + 1], s.dirs[i * 3 + 2]) - 1) > 1e-5) unit = false
    }
    expect(sorted && unit).toBe(true)
    expect(s.mag[0]).toBeGreaterThanOrEqual(from)
    expect(s.mag[s.count - 1]).toBeLessThanOrEqual(to)
  })
  it('places a known star: HD 189733, magnitude 7.67, 19.8 parsecs away', () => {
    const s = unpackStars(bin('stars-faint')), d = skyDirection(300.1821, 22.7109)
    let best = -1, gap = Infinity
    for (let i = 0; i < s.count; i++) { const g = Math.hypot(s.dirs[i * 3] - d[0], s.dirs[i * 3 + 1] - d[2], s.dirs[i * 3 + 2] + d[1]); if (g < gap) { gap = g; best = i } }
    expect(gap / DEG).toBeLessThan(0.01)
    // Tycho's scale runs a little fainter than the visual one.
    expect(Math.abs(s.mag[best] - 7.67)).toBeLessThan(0.15)
    expect(Math.abs(s.dist[best] - 19.8)).toBeLessThan(0.3)
  })
  it('counts the stars above a limit', () => {
    const m = Float32Array.from([1, 2, 2, 3])
    expect([0, 2, 2.5, 9].map((x) => brighterThan(m, x))).toEqual([0, 3, 3, 4])
  })
})

describe('the catalogue of nebulae, clusters and galaxies', () => {
  it('holds every object once, from bright to faint, each with a place in the sky', () => {
    expect(sky.deep.length).toBeGreaterThan(12_000)
    expect(sky.deepById.size).toBe(sky.deep.length)
    expect(sky.deep.every((d, i) => !i || d.rank >= sky.deep[i - 1].rank)).toBe(true)
    expect(sky.deep.every((d) => Math.abs(Math.hypot(...d.dir) - 1) < 1e-9 && Math.abs(d.dec) <= 90)).toBe(true)
  })
  it('has all of Messier’s list', () => {
    const have = new Set(sky.deep.map((d) => d.messier))
    // M40 and M73 are chance groups of a few stars, and M102 is M101 or NGC 5866.
    expect(Array.from({ length: 110 }, (_, i) => i + 1).filter((m) => !have.has(m) && m !== 40 && m !== 73 && m !== 102)).toEqual([])
  })
})

describe('photographs', () => {
  const all = Object.entries(book)
  it('belong to a listed object, carry a credit and exist in every size', () => {
    for (const [code, p] of all) {
      expect(sky.deepById.has(`dso:${code}`), code).toBe(true)
      expect(p.credit.length, code).toBeGreaterThan(2)
      expect(p.page, code).toMatch(/^https:\/\//)
      expect(p.sizes.length, code).toBeGreaterThan(0)
      for (const s of p.sizes) expect(existsSync(`public/photos/${photoSlug(code)}-${s}.webp`), `${code} ${s}`).toBe(true)
      if (p.inside) expect(book[p.inside]?.inside, code).toBeUndefined()
    }
    expect(new Set(all.map(([, p]) => p.cell)).size).toBe(all.length)
    expect(Math.max(...all.map(([, p]) => p.cell))).toBeLessThan(CELLS * CELLS)
  })
  it('lie on their object, the right way round', () => {
    for (const [code, p] of all) {
      const d = sky.deepById.get(`dso:${code}`)!, half = Math.max(Math.hypot(...p.u), Math.hypot(...p.v))
      expect(apart([d.ra, d.dec], p.at), code).toBeLessThan(half * 1.1 + 0.02)
      // East is to the left when north is up, so no picture may be mirrored.
      expect(p.u[0] * p.v[1] - p.v[0] * p.u[1], code).toBeLessThan(0)
      expect(Math.abs(p.u[0] * p.v[0] + p.u[1] * p.v[1]) / half ** 2, code).toBeLessThan(0.01)
    }
  })
  it('picks the smallest size that is sharp enough', () => {
    const p = { sizes: [512, 2048, 4096] } as Photo
    expect([photoSize(p, 100), photoSize(p, 600), photoSize(p, 9000), photoSize(p, 9000, 2048)]).toEqual([512, 2048, 4096, 2048])
  })
})

describe('distant galaxies', () => {
  const g = unpackGalaxies(bin('galaxies'))
  it('fill the nearby universe', () => {
    expect(g.count).toBe(35_600)
    const far = Array.from({ length: g.count }, (_, i) => Math.hypot(g.at[i * 3], g.at[i * 3 + 1], g.at[i * 3 + 2])).sort((a, b) => a - b)
    expect(far[0]).toBeGreaterThan(1)
    expect(far[Math.floor(g.count * 0.99)]).toBeLessThan(330)
  })
  it('crowd together in the Coma Cluster', () => {
    const d = skyDirection(194.95, 27.98), mpc = 100, c = [d[0] * mpc, d[2] * mpc, -d[1] * mpc]
    let n = 0
    for (let i = 0; i < g.count; i++) if (Math.hypot(g.at[i * 3] - c[0], g.at[i * 3 + 1] - c[1], g.at[i * 3 + 2] - c[2]) < 15) n++
    // The same ball would hold about four if galaxies were spread evenly.
    expect(n).toBeGreaterThan(80)
  })
})
