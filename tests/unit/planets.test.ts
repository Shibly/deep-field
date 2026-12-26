import { describe, expect, it } from 'vitest'
import { PLANET_ERROR_ARCMIN as LIMIT, MOON_ERROR_ARCMIN } from '../../src/data/accuracy.ts'
import horizons from '../fixtures/horizons.json' with { type: 'json' }
import { eqToEcl, angleBetween, len, sub, scale, DEG, AU, J2000, type Vec3 } from '../../src/ephemeris/vec.ts'
import { Body, GeoMoon, HelioVector, MakeTime } from 'astronomy-engine'

/** Fixtures are in TDB, so build the time from terrestrial time rather than from the app's UTC clock. */
const atTt = (jd: number) => {
  let t = MakeTime(jd - J2000)
  for (let i = 0; i < 4; i++) t = t.AddDays(jd - J2000 - t.tt)
  return t
}
const ARCMIN = DEG / 60

/**
 * Largest heliocentric direction error in arcminutes: [1950 to 2050, 1000 BC to AD 3000].
 * These are the figures quoted in src/data/accuracy.ts. The series degrade with distance from J2000.
 */

describe('planet positions against JPL Horizons', () => {
  for (const [name, [modern, longRange]] of Object.entries(LIMIT)) {
    it(`${name} stays within ${modern}' this century and ${longRange}' from 1000 BC to AD 3000`, () => {
      const rows = (horizons as unknown as Record<string, number[][]>)[`planet-${name}`]
      expect(rows.length).toBe(18)
      const errors = rows.map((s) => {
        const v = HelioVector(Body[(name[0].toUpperCase() + name.slice(1)) as keyof typeof Body], atTt(s[0]))
        const got = scale(eqToEcl([v.x, v.y, v.z]), AU / 1000)
        const want = s.slice(1, 4) as Vec3
        return { year: 2000 + (s[0] - J2000) / 365.25, arcmin: angleBetween(got, want) / ARCMIN, radial: Math.abs(len(got) - len(want)) / len(want), km: len(sub(got, want)) }
      })
      const worst = errors.reduce((a, b) => (b.arcmin > a.arcmin ? b : a))
      expect(Math.max(...errors.filter((e) => e.year >= 1950 && e.year <= 2050).map((e) => e.arcmin))).toBeLessThan(modern)
      expect(worst.arcmin).toBeLessThan(longRange)
      expect(Math.max(...errors.map((e) => e.radial)), 'distance error').toBeLessThan(name === 'pluto' ? 1e-2 : 3e-3)
    })
  }

  it('the Moon stays within its stated error', () => {
    const errors = (horizons as unknown as Record<string, number[][]>)['planet-moon'].map((s) => {
      const v = GeoMoon(atTt(s[0]))
      return { year: 2000 + (s[0] - J2000) / 365.25, arcmin: angleBetween(eqToEcl([v.x, v.y, v.z]), s.slice(1, 4) as Vec3) / ARCMIN }
    })
    expect(Math.max(...errors.filter((e) => e.year >= 1950 && e.year <= 2050).map((e) => e.arcmin))).toBeLessThan(MOON_ERROR_ARCMIN[0])
    expect(Math.max(...errors.map((e) => e.arcmin))).toBeLessThan(MOON_ERROR_ARCMIN[1])
  })
})
