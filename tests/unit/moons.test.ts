import { describe, expect, it } from 'vitest'
import horizons from '../fixtures/horizons.json' with { type: 'json' }
import { SATELLITES } from '../../src/ephemeris/system.ts'
import { satelliteOrbitPoints, satellitePosition } from '../../src/ephemeris/satellite.ts'
import { len, sub, type Vec3 } from '../../src/ephemeris/vec.ts'

const moons = (horizons as unknown as { moons: Record<string, number[][]> }).moons

describe('fitted moon orbits against JPL Horizons hold-out samples, 1950 to 2050', () => {
  it('covers every fitted moon', () => expect(Object.keys(moons).sort()).toEqual(Object.keys(SATELLITES).sort()))

  for (const [name, rows] of Object.entries(moons)) {
    it(`${name} is as accurate as the app claims`, () => {
      const fit = SATELLITES[name]
      for (const s of rows) {
        const error = len(sub(satellitePosition(fit.orbit, s[0]), s.slice(1, 4) as Vec3))
        // The published maximum covers all 60 hold-out samples; allow only for rounding on export.
        expect(error).toBeLessThanOrEqual(fit.maxKm * 1.02 + 1)
      }
    })
  }

  it('draws the orbit line through the moon', () => {
    const { orbit } = SATELLITES.titan
    const p = satellitePosition(orbit, 2460000)
    const near = Math.min(...satelliteOrbitPoints(orbit, 2460000, 2000).map((q) => len(sub(p, q))))
    expect(near).toBeLessThan(orbit.a * 0.002)
  })

  it('keeps well-known moons within a tenth of a degree', () => {
    for (const id of ['io', 'europa', 'ganymede', 'callisto', 'titan', 'enceladus', 'triton', 'phobos', 'deimos', 'charon'])
      expect(SATELLITES[id].maxDeg, id).toBeLessThan(0.1)
  })
})
