import { describe, expect, it } from 'vitest'
import { type EventKind, brightPlanetArc, eventsOfYear } from '../../src/ephemeris/events.ts'

const find = (year: number, kind: EventKind, title: RegExp) => eventsOfYear(year).filter((e) => e.kind === kind && title.test(e.title))
const minutesFrom = (ms: number, iso: string) => Math.abs(ms - Date.parse(iso)) / 60_000

/** Published times: NASA eclipse and transit catalogues, and the 2020 great conjunction. */
describe('event finder', () => {
  it('finds the total solar eclipse of 8 April 2024', () => {
    const [e] = find(2024, 'solar-eclipse', /Total/)
    expect(minutesFrom(e.ms, '2024-04-08T18:17:00Z')).toBeLessThan(2)
    expect(e.lat).toBeCloseTo(25.3, 0); expect(e.lon).toBeCloseTo(-104.1, 0)
  })
  it('finds eclipses of the nineteenth and twenty-first centuries', () => {
    expect(minutesFrom(find(1919, 'solar-eclipse', /Total/)[0].ms, '1919-05-29T13:08:00Z')).toBeLessThan(3)
    expect(minutesFrom(find(2025, 'lunar-eclipse', /Total/)[0].ms, '2025-03-14T06:59:00Z')).toBeLessThan(3)
    expect(find(2026, 'solar-eclipse', /Total/).map((e) => new Date(e.ms).toISOString().slice(0, 10))).toEqual(['2026-08-12'])
  })
  it('finds transits', () => {
    expect(minutesFrom(find(2012, 'transit', /Venus/)[0].ms, '2012-06-06T01:29:00Z')).toBeLessThan(3)
    expect(minutesFrom(find(2019, 'transit', /Mercury/)[0].ms, '2019-11-11T15:20:00Z')).toBeLessThan(3)
    expect(find(2020, 'transit', /./)).toEqual([])
  })
  it('finds oppositions and close meetings', () => {
    expect(new Date(find(2003, 'opposition', /Mars/)[0].ms).toISOString().slice(0, 10)).toBe('2003-08-28')
    const great = find(2020, 'close', /Jupiter meets Saturn/)[0]
    expect(minutesFrom(great.ms, '2020-12-21T18:20:00Z')).toBeLessThan(30)
    expect(great.text).toContain('6 arcminutes')
  })
  it('finds the gathering of 2040', () => {
    const [e] = find(2040, 'alignment', /./).filter((x) => brightPlanetArc(x.ms) < 12)
    expect(new Date(e.ms).toISOString().slice(0, 7)).toBe('2040-09')
  })
  it('works far from today and keeps events in order', () => {
    for (const y of [-500, 1066, 2600]) {
      const list = eventsOfYear(y)
      expect(list.length).toBeGreaterThan(15)
      expect(list.every((e, i) => i === 0 || e.ms >= list[i - 1].ms)).toBe(true)
      expect(new Set(list.map((e) => e.id)).size).toBe(list.length)
      expect(list.filter((e) => e.kind === 'season')).toHaveLength(4)
    }
  })
})
