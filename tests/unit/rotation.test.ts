import { Body, Equator, Horizon, MakeTime, Observer, RotationAxis } from 'astronomy-engine'
import { describe, expect, it } from 'vitest'
import { earthOrientation, iauOrientation, ROTATION, type Orientation } from '../../src/ephemeris/rotation.ts'
import { relativePosition } from '../../src/ephemeris/system.ts'
import { astroTime, jdTt, msFromCalendar } from '../../src/ephemeris/time.ts'
import { DEG, J2000, angleBetween, cross, dot, eclToEq, fromRaDec, len, scale, type Vec3 } from '../../src/ephemeris/vec.ts'

const lonLat = (o: Orientation, dir: Vec3) => {
  const n = len(dir)
  return [Math.atan2(dot(o.y, dir), dot(o.x, dir)) / DEG, Math.asin(dot(o.z, dir) / n) / DEG]
}

describe('rotation', () => {
  it('builds orthonormal right-handed axes for every body', () => {
    for (const id of Object.keys(ROTATION)) {
      const o = iauOrientation(id, J2000 + 9000)
      if (!o) continue
      for (const a of [o.x, o.y, o.z]) expect(len(a)).toBeCloseTo(1, 10)
      expect(dot(cross(o.x, o.y), o.z)).toBeCloseTo(1, 10)
    }
  })

  it('matches Astronomy Engine\'s independent axes for the Sun and planets', () => {
    const t = MakeTime(new Date('2026-06-01T00:00:00Z'))
    for (const b of ['Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'] as const) {
      const axis = RotationAxis(Body[b], t)
      const o = iauOrientation(b.toLowerCase(), t.tt + J2000)!
      expect(angleBetween(eclToEq(o.z), fromRaDec(axis.ra * 15 * DEG, axis.dec * DEG)) / DEG, `${b} pole`).toBeLessThan(0.05)
    }
  })

  it('spins Venus and Uranus backwards and Venus slowest', () => {
    expect(ROTATION.venus.pm![1]).toBeLessThan(0)
    expect(ROTATION.uranus.pm![1]).toBeLessThan(0)
    expect(360 / Math.abs(ROTATION.venus.pm![1])).toBeCloseTo(243.02, 1)
    expect((360 / ROTATION.jupiter.pm![1]) * 24).toBeCloseTo(9.925, 2)
  })

  it('puts the Sun overhead where an almanac says it is', () => {
    // At the June solstice of 2026, noon UTC, the subsolar point is near 0 E (equation of time) and 23.44 N.
    const ms = msFromCalendar(2026, 6, 21, 12)
    const earth = relativePosition({ id: 'earth', motion: { kind: 'planet' } }, ms)
    const [lon, lat] = lonLat(earthOrientation(astroTime(ms)), scale(earth, -1))
    expect(lat).toBeCloseTo(23.44, 1)
    expect(Math.abs(lon)).toBeLessThan(1)
    const sun = Equator(Body.Sun, astroTime(ms), new Observer(lat, lon, 0), true, true)
    expect(Horizon(astroTime(ms), new Observer(lat, lon, 0), sun.ra, sun.dec).altitude).toBeGreaterThan(89.9)
  })

  it('keeps the Moon\'s near side toward Earth within libration', () => {
    for (let d = 0; d < 60; d += 5) {
      const ms = msFromCalendar(2026, 3, 1 + d)
      const moon = relativePosition({ id: 'moon', parent: 'earth', motion: { kind: 'luna' } }, ms)
      const [lon, lat] = lonLat(iauOrientation('moon', jdTt(ms))!, scale(moon, -1))
      expect(Math.abs(lon)).toBeLessThan(8.5)
      expect(Math.abs(lat)).toBeLessThan(7.5)
    }
  })

  it('keeps tidally locked moons facing their planets', () => {
    const ms = msFromCalendar(2026, 1, 1)
    for (const [id, parent] of [['io', 'jupiter'], ['europa', 'jupiter'], ['ganymede', 'jupiter'], ['callisto', 'jupiter'], ['titan', 'saturn'], ['enceladus', 'saturn'], ['rhea', 'saturn'], ['ariel', 'uranus'], ['titania', 'uranus'], ['triton', 'neptune'], ['phobos', 'mars'], ['charon', 'pluto']]) {
      const r = relativePosition({ id, parent, motion: { kind: 'satellite' } }, ms)
      const [lon] = lonLat(iauOrientation(id, jdTt(ms))!, scale(r, -1))
      // IAU prime meridians are pinned to craters, so they sit up to a few degrees off the mean sub-planet point.
      expect(Math.abs(lon), id).toBeLessThan(6)
    }
  })
})
