import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CORE_BODIES } from '../../src/data/bodies.ts'
import { type MinorMoon, addTabled, minorMoonBody, parseSmallBodies, probeBody, smallBody, smallDiameter } from '../../src/data/catalogue.ts'
import { physical, rotationHours } from '../../src/data/derive.ts'
import { FACTS } from '../../src/data/facts.ts'
import { FEATURES } from '../../src/data/features.ts'
import images from '../../src/data/generated/images.json' with { type: 'json' }
import { MISSIONS } from '../../src/data/missions.ts'
import { buildIndex, search } from '../../src/data/search.ts'
import { validateBody, validateElements } from '../../src/data/validate.ts'
import { SCALES } from '../../src/engine/scale.ts'
import { World, orbitPeriod } from '../../src/engine/world.ts'
import { relativePosition } from '../../src/ephemeris/system.ts'
import { msFromJdUt } from '../../src/ephemeris/time.ts'
import { trackPosition } from '../../src/ephemeris/track.ts'
import { DEG, angleBetween } from '../../src/ephemeris/vec.ts'
import { yearlyPosition } from '../../src/ephemeris/yearly.ts'

const load = (n: string) => JSON.parse(readFileSync(new URL(`../../public/data/${n}.json`, import.meta.url), 'utf8'))
const moons = load('minor-moons').rows as MinorMoon[]
const tables = load('orbit-tables')
const small = addTabled(parseSmallBodies(load('smallbodies'), moons.map((m) => m.id)), tables)
const probes = load('probes') as Record<string, number[][]>
const catalogue = { small, smallById: new Map(small.map((r) => [r.id, r])), tables, moons, probes }
const known = new Set(CORE_BODIES.map((b) => b.id))

describe('data validation', () => {
  it('accepts every bundled body', () => {
    const all = [...CORE_BODIES, ...small.map((r) => smallBody(r, tables[r.id])), ...moons.map(minorMoonBody), ...Object.entries(probes).map(([id, r]) => probeBody(id, r))]
    const problems = all.flatMap((b) => validateBody(b, (id) => known.has(id)).map((p) => `${b.id}: ${p}`))
    expect(problems).toEqual([])
    expect(all.length).toBeGreaterThan(5200)
  })
  it('gives every body its own id', () => {
    const ids = [...CORE_BODIES.map((b) => b.id), ...small.map((r) => r.id), ...moons.map((m) => m.id), ...Object.keys(probes)]
    const twice = ids.filter((x, i) => ids.indexOf(x) !== i)
    expect(twice).toEqual([])
  })
  it('rejects missing and impossible elements', () => {
    const good = { e: 0.1, q: 1, i: 5, node: 10, peri: 20, tp: 2460000 }
    expect(validateElements(good)).toBeNull()
    expect(validateElements({ ...good, e: Number.NaN })).toMatch(/missing/)
    expect(validateElements({ ...good, e: -0.1 })).toMatch(/impossible/)
    expect(validateElements({ ...good, q: 0 })).toMatch(/range/)
    expect(validateElements({ ...good, i: 200 })).toMatch(/range/)
  })
  it('points facts, places, missions and photographs at bodies that exist', () => {
    const ids = new Set([...known, ...small.map((r) => r.id)])
    for (const id of [...Object.keys(FACTS), ...FEATURES.map((f) => f.body), ...MISSIONS.flatMap((m) => m.targets.map((t) => t.body)), ...Object.keys(images).filter((k) => !k.startsWith('dso:'))]) expect(ids, id).toContain(id)
    for (const m of MISSIONS) if (m.probe) expect(probes[m.probe], m.name).toBeDefined()
    for (const [id, f] of Object.entries(FACTS)) if (f.atmosphere) { const sum = f.atmosphere.gases.reduce((s, [, p]) => s + p, 0); expect(sum, id).toBeGreaterThan(98); expect(sum, id).toBeLessThan(101) }
  })
})

describe('derived quantities match published values', () => {
  const p = (id: string) => physical(CORE_BODIES.find((b) => b.id === id)!)
  it.each([['earth', 5.972e24, 5513, 9.8, 11.18], ['jupiter', 1.898e27, 1326, 24.8, 59.5], ['moon', 7.346e22, 3344, 1.62, 2.38], ['mars', 6.417e23, 3934, 3.71, 5.03]])('%s', (id, mass, density, g, v) => {
    const x = p(id)
    expect(x.mass!.value / mass).toBeCloseTo(1, 2)
    expect(x.density!.value / density).toBeCloseTo(1, 2)
    expect(x.gravity!.value / g).toBeCloseTo(1, 1)
    expect(x.escape!.value / v).toBeCloseTo(1, 1)
  })
  it('keeps the direction of rotation', () => {
    const h = (id: string) => rotationHours(CORE_BODIES.find((b) => b.id === id)!)!.value
    expect(h('venus') / 24).toBeCloseTo(-243.02, 1)
    expect(h('uranus')).toBeCloseTo(-17.24, 1)
    expect(h('mars')).toBeCloseTo(24.62, 1)
  })
  it('knows the sizes of the dwarf planets', () => {
    expect(smallDiameter(catalogue.smallById.get('eris')!)).toEqual({ km: 2326, estimated: false })
    expect(smallDiameter(catalogue.smallById.get('ceres')!).km).toBeCloseTo(939, 0)
  })
})

describe('motion', () => {
  it('states the measured error of every minor moon', () => {
    for (const m of moons) expect(m.maxDeg, m.name).toBeLessThan(20)
    expect(moons.length).toBeGreaterThan(400)
  })
  it('passes exactly through the yearly samples', () => {
    const m = moons.find((x) => x.id === 'elara')!
    const [jd, , a] = m.orbit.rows[10]
    const r = Math.hypot(...yearlyPosition(m.orbit, jd))
    expect(r).toBeGreaterThan(a * 0.7); expect(r).toBeLessThan(a * 1.35)
  })
  it('follows spacecraft through their tracked points', () => {
    const v = probes['voyager-2']
    for (const i of [5, 100, 300]) expect(Math.hypot(...trackPosition(v, v[i][0]).map((x, k) => x - v[i][k + 1]))).toBeLessThan(1)
  })
  it('holds a fast moon still when time runs too fast to show it', () => {
    const w = new World(CORE_BODIES), io = w.get('io')
    const start = msFromJdUt(2461000), step = 86_400_000 * 0.5
    w.update(start, SCALES.cinematic, step)
    const first = io.rel
    for (let i = 1; i < 400; i++) w.update(start + i * step, SCALES.cinematic, step)
    expect(io.held).toBe(true)
    expect(angleBetween(first, io.rel) / DEG).toBeLessThan(25)
    // Exact positions return as soon as no step is given.
    w.update(start + 1e9, SCALES.cinematic)
    expect(io.rel).toEqual(relativePosition(io.body, start + 1e9))
    expect(orbitPeriod(io.body, start, 1.8 * 86_400_000) / 86_400_000).toBeCloseTo(1.769, 2)
  })
})

describe('search', () => {
  const index = buildIndex(catalogue)
  it.each([['mars', 'mars'], ['europa', 'europa'], ['hiiaka', undefined], ['halley', 'halley'], ['99942', 'apophis'], ['olymp', 'mars/olympus-mons'], ['voyager 1', 'voyager-1'], ['ceres', 'ceres'], ['apollo 11', 'mission:apollo-11'], ['chang’e 4', 'mission:change-4']])('%s', (q, id) => {
    expect(search(index, q)[0]?.id).toBe(id)
  })
})
