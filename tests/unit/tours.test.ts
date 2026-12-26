import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import images from '../../src/data/generated/images.json' with { type: 'json' }
import { CORE_BODIES } from '../../src/data/bodies.ts'
import { FEATURES } from '../../src/data/features.ts'
import { PROBE_NAMES, parseSmallBodies } from '../../src/data/catalogue.ts'
import { GALAXY_ID, parseSky } from '../../src/data/skydata.ts'
import { TOURS } from '../../src/data/tours.ts'
import { heliocentricPosition } from '../../src/ephemeris/system.ts'
import { AU, type Vec3, angleBetween, len, sub } from '../../src/ephemeris/vec.ts'
import { averageKm, length, likeness } from '../../src/data/model.ts'

const find = (id: string) => CORE_BODIES.find((b) => b.id === id)
const at = (id: string, ms: number): Vec3 => heliocentricPosition(find(id)!, ms, find)
const json = (n: string) => JSON.parse(readFileSync(`public/data/${n}.json`, 'utf8'))

describe('guided tours', () => {
  const small = new Set(parseSmallBodies(json('smallbodies')).map((r) => r.id))
  const sky = parseSky(json('stars').rows, json('dso').rows, json('constellations').constellations ?? json('constellations').items)
  const exists = (id: string) => id === 'saturn-rings' || !!find(id) || small.has(id) || id in PROBE_NAMES || FEATURES.some((f) => f.id === id) || sky.star.has(id) || sky.deepById.has(id) || id === GALAXY_ID
  it('only visits things that exist, on dates that parse', () => {
    for (const t of TOURS) {
      expect(t.face.startsWith('photo:') ? t.face.slice(6) in images : !!find(t.face), t.face).toBe(true)
      for (const { title, shot } of t.stops) {
        for (const id of [shot.at, shot.mark, shot.from, shot.beside]) if (id) expect(exists(id), `${t.id}, ${title}: ${id}`).toBe(true)
        if (shot.date) expect(Number.isFinite(Date.parse(shot.date)), title).toBe(true)
        if (shot.mode === 'sky') expect(shot.place, title).toBeDefined()
      }
    }
  })
  it('keeps captions short enough to read', () => {
    for (const t of TOURS) for (const s of t.stops) { expect(s.text.length, s.title).toBeLessThan(270); expect(s.title.length, s.title).toBeLessThan(40) }
  })
  it('shows Galileo’s first night as he drew it: two moons on one side of Jupiter and one on the other', () => {
    const ms = Date.parse('1610-01-07T17:30:00Z'), J = at('jupiter', ms), E = at('earth', ms), out = sub(J, E)
    // Along the ecliptic, positive to the east, in radii of Jupiter.
    const side = (id: string) => { const o = sub(at(id, ms), J), d = len(out); return (-out[1] * o[0] + out[0] * o[1]) / d / 71_492_000 }
    expect(side('ganymede') * side('callisto')).toBeLessThan(0)
    expect(side('io') * side('callisto')).toBeGreaterThan(0)
    // Io and Europa stood so close together that his telescope showed them as one.
    expect(Math.abs(side('io') - side('europa'))).toBeLessThan(1.5)
  })
  it('catches Venus on the Sun over Tahiti in 1769, and half lit in December 1610', () => {
    const ms = Date.parse('1769-06-03T20:30:00Z'), E = at('earth', ms)
    expect(angleBetween(sub(at('venus', ms), E), sub(at('sun', ms), E)) * 57.2958).toBeLessThan(0.27)
    const p = Date.parse('1610-12-05T17:00:00Z'), V = at('venus', p)
    const lit = (1 + Math.cos(angleBetween(sub(at('sun', p), V), sub(at('earth', p), V)))) / 2
    expect(lit).toBeGreaterThan(0.4); expect(lit).toBeLessThan(0.7)
  })
  it('quotes sizes that match the data', () => {
    const w = (id: string) => find(id)!.radii[0] * 2
    expect(Math.round(w('sun') / w('earth'))).toBe(109)
    expect(w('earth') / w('sun') * 1000).toBeCloseTo(9.2, 0)
    expect(Math.round((w('neptune') / w('sun')) * 1000)).toBe(36)
    expect(AU / 1000 / w('sun')).toBeGreaterThan(100); expect(AU / 1000 / w('sun')).toBeLessThan(110)
    expect(384_400 / w('earth')).toBeCloseTo(30, 0)
  })
  it('finds average distances that match the published orbits', () => {
    for (const [id, years, au] of [['mercury', 0.24, 0.3871], ['earth', 1, 1], ['jupiter', 11.9, 5.203], ['neptune', 165, 30.07], ['pluto', 248, 39.48]] as const) expect(averageKm(id, years) * 1000 / AU / au).toBeCloseTo(1, 2)
  })
  it('describes model sizes in everyday terms', () => {
    expect([length(9.2), length(107_500), length(3.2e6), likeness(9.2), likeness(1000)]).toEqual(['9.2 mm', '108 m', '3.2 km', 'a pea', 'a hula hoop'])
  })
})
