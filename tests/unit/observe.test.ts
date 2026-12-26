import { readFileSync } from 'node:fs'
import { Body, Equator, Horizon, Observer } from 'astronomy-engine'
import { describe, expect, it } from 'vitest'
import images from '../../src/data/generated/images.json' with { type: 'json' }
import { buildIndex, search } from '../../src/data/search.ts'
import { SKY_NOTES } from '../../src/data/skyfacts.ts'
import { GROUNDS } from '../../src/data/grounds.ts'
import { deepName, parseSky, skyDirection, starName } from '../../src/data/skydata.ts'
import { CORE_BODIES } from '../../src/data/bodies.ts'
import { altAz, constellationAt, fromAltAz, localFrame, nextDark, raDecOf, riseSet, sunShowing } from '../../src/ephemeris/observe.ts'
import { earthOrientation } from '../../src/ephemeris/rotation.ts'
import { heliocentricPosition } from '../../src/ephemeris/system.ts'
import { astroTime } from '../../src/ephemeris/time.ts'
import { add, sub } from '../../src/ephemeris/vec.ts'

const body = (id: string) => CORE_BODIES.find((b) => b.id === id)
const RADII: [number, number, number] = [6378.137, 6378.137, 6356.752]
const places = [{ lat: 51.4779, lon: 0 }, { lat: -33.87, lon: 151.21 }, { lat: 23.81, lon: 90.41 }, { lat: 78.2, lon: 15.6 }]
const near = (ms: number | null, iso: string, minutes: number) => expect(Math.abs(ms! - Date.parse(iso)) / 60_000).toBeLessThan(minutes)

describe('the sky from a place on Earth', () => {
  it('puts the Sun, Moon and planets where an independent library does', () => {
    for (const iso of ['1999-08-11T11:00:00Z', '2026-12-27T20:00:00Z', '2050-03-01T03:00:00Z']) {
      const ms = Date.parse(iso), t = astroTime(ms)
      for (const p of places) {
        const f = localFrame(earthOrientation(t), RADII, p)
        const eye = add(heliocentricPosition(body('earth')!, ms, body), f.offset)
        for (const id of ['sun', 'moon', 'venus', 'jupiter', 'saturn']) {
          const got = altAz(sub(heliocentricPosition(body(id)!, ms, body), eye), f)
          const o = new Observer(p.lat, p.lon, 0), eq = Equator(id === 'sun' ? Body.Sun : id === 'moon' ? Body.Moon : (id[0].toUpperCase() + id.slice(1)) as Body, t, o, true, true)
          const want = Horizon(t, o, eq.ra, eq.dec)
          expect(Math.abs(got.alt - want.altitude), `${id} ${iso} altitude`).toBeLessThan(0.02)
          expect(Math.abs(Math.sin(((got.az - want.azimuth) * Math.PI) / 180)) * Math.cos((got.alt * Math.PI) / 180), `${id} ${iso} azimuth`).toBeLessThan(0.0004)
        }
      }
    }
  })
  it('turns directions both ways', () => {
    const f = localFrame(earthOrientation(astroTime(0)), RADII, places[2])
    const a = altAz(fromAltAz(35, 220, f), f)
    expect(a.alt).toBeCloseTo(35, 9); expect(a.az).toBeCloseTo(220, 9)
    const r = raDecOf(skyDirection(101.287, -16.716))
    expect(r.ra).toBeCloseTo(101.287, 6); expect(r.dec).toBeCloseTo(-16.716, 6)
  })
  it('keeps Polaris at the height of the latitude', () => {
    const f = localFrame(earthOrientation(astroTime(Date.parse('2026-06-01T00:00:00Z'))), RADII, places[0])
    expect(Math.abs(altAz(skyDirection(37.9546, 89.2641), f).alt - 51.48)).toBeLessThan(0.75)
  })
  // Almanac times for Greenwich at the June solstice: sunrise 03:43, sunset 20:21.
  it('finds sunrise and sunset', () => {
    const r = riseSet('sun', Date.parse('2026-06-21T00:00:00Z'), places[0])!
    near(r.rise, '2026-06-21T03:43:00Z', 2); near(r.set, '2026-06-21T20:21:00Z', 2)
    expect(r.highAlt).toBeCloseTo(90 - 51.48 + 23.44, 0)
  })
  it('knows when the Sun never sets and nights stay light', () => {
    const june = Date.parse('2026-06-21T00:00:00Z')
    expect(riseSet('sun', june, places[3])!.set).toBeNull()
    expect(nextDark(june, places[0])).toBeNull()
    expect(nextDark(Date.parse('2026-12-21T12:00:00Z'), places[0])).not.toBeNull()
  })
  it('measures how much of the Sun an eclipse hides', () => {
    expect(sunShowing(1, 1, 3)).toBe(1); expect(sunShowing(1, 1.05, 0)).toBe(0); expect(sunShowing(1, 0.9, 0)).toBeCloseTo(0.19, 9)
    expect(sunShowing(1, 1, 1)).toBeCloseTo(1 - 0.391, 3)
  })
})

describe('sky catalogue', () => {
  const read = (f: string) => JSON.parse(readFileSync(new URL(`../../public/data/${f}.json`, import.meta.url), 'utf8'))
  const sky = parseSky(read('stars').rows, read('dso').rows, read('constellations').items)
  it('names stars and nebulae the way people do', () => {
    expect(starName(sky.star.get('star:32349')!, sky.con)).toBe('Sirius')
    expect(starName(sky.star.get('star:71683')!, sky.con)).toBe('Rigil Kentaurus')
    expect(deepName(sky.deepById.get('dso:NGC 224')!)).toBe('Andromeda Galaxy')
    expect(new Set(sky.stars.map((s) => s.id)).size).toBe(sky.stars.length)
    expect(new Set(sky.deep.map((s) => s.id)).size).toBe(sky.deep.length)
  })
  it('holds 88 constellations, each around its own stars', () => {
    expect(sky.constellations).toHaveLength(88)
    expect(constellationAt(83.82, -5.39)).toBe('Ori')
    const wrong = sky.stars.filter((s) => s.mag < 3.5 && constellationAt(s.ra, s.dec) !== s.con)
    expect(wrong.map((s) => s.name)).toEqual([])
  })
  it('points notes and photographs at objects that exist', () => {
    for (const id of [...Object.keys(SKY_NOTES), ...Object.keys(images).filter((k) => k.startsWith('dso:'))]) expect(sky.star.has(id) || sky.deepById.has(id), id).toBe(true)
  })
  it('is found by common names and catalogue numbers', () => {
    const index = buildIndex(null, sky)
    for (const [q, id] of [['betelgeuse', 'star:27989'], ['alpha centauri', 'star:71683'], ['m31', 'dso:NGC 224'], ['messier 42', 'dso:NGC 1976'], ['ngc 5194', 'dso:NGC 5194'], ['orion nebula', 'dso:NGC 1976'], ['orion', 'con:Ori'], ['mars', 'mars'], ['io', 'io'], ['pleiades', 'dso:Mel022']] as const) expect(search(index, q)[0]?.id, q).toBe(id)
  })
  it('only offers grounds that load with the core bodies', () => {
    for (const g of GROUNDS) expect(CORE_BODIES.some((b) => b.id === g), g).toBe(true)
  })
  it('gives believable distances', () => {
    for (const d of sky.deep) if (d.distPc) {
      if (d.kind !== 'galaxy' && d.kind !== 'group') expect(d.distPc, d.code).toBeLessThan(2e6)
      if (d.kind === 'galaxy') expect(d.distPc, d.code).toBeGreaterThan(4e4)
    }
    expect(sky.deepById.get('dso:NGC 224')!.distPc! * 3.26156).toBeCloseTo(2_495_000, -4)
  })
})
