import { describe, expect, it } from 'vitest'
import horizons from '../fixtures/horizons.json' with { type: 'json' }
import { type ElementTable, GM_SUN, eccentricAnomaly, elementsToPosition, tablePosition } from '../../src/ephemeris/kepler.ts'
import { osculating, velocity } from '../../src/ephemeris/osculating.ts'
import { msFromJdUt } from '../../src/ephemeris/time.ts'
import { AU, DEG, J2000, angleBetween, len, sub, type Vec3 } from '../../src/ephemeris/vec.ts'

describe('Kepler solver', () => {
  it('satisfies Kepler\'s equation for every eccentricity and phase', () => {
    for (let e = 0; e < 0.9999; e += 0.0371) for (let M = -3.14; M <= 3.14; M += 0.113) {
      const E = eccentricAnomaly(M, e)
      expect(Math.abs(E - e * Math.sin(E) - M)).toBeLessThan(1e-11)
    }
  })

  it('is continuous across the parabola', () => {
    const at = (e: number) => elementsToPosition({ e, q: 0.5, i: 30, node: 40, peri: 50, tp: J2000 }, J2000 + 60)
    expect(len(sub(at(1 - 1e-5), at(1))) / AU).toBeLessThan(1e-4)
    expect(len(sub(at(1 + 1e-5), at(1))) / AU).toBeLessThan(1e-4)
  })

  it('recovers its own elements from the motion', () => {
    const el = { e: 0.2, q: 2, i: 12, node: 100, peri: 200, tp: J2000 - 300 }
    const ms = msFromJdUt(J2000)
    const pos = (t: number) => elementsToPosition(el, J2000 + (t - ms) / 86400000)
    const o = osculating(pos(ms), velocity(pos, ms), GM_SUN)
    expect(o.e).toBeCloseTo(0.2, 6)
    expect(o.a / AU).toBeCloseTo(2.5, 6)
    expect(o.incDeg).toBeCloseTo(12, 6)
    expect(o.nodeDeg).toBeCloseTo(100, 5)
    expect(o.periDeg).toBeCloseTo(200, 4)
  })
})

describe('notable small bodies against Horizons hold-out samples, 1900 to 2100', async () => {
  const { readFileSync } = await import('node:fs')
  const tables = JSON.parse(readFileSync('public/data/orbit-tables.json', 'utf8')) as Record<string, { rows: ElementTable; maxDeg: number }>
  const tests = (horizons as unknown as { tables: Record<string, number[][]> }).tables
  for (const [name, { rows, maxDeg }] of Object.entries(tables)) {
    it(`${name} is as accurate as the app claims`, () => {
      const worst = Math.max(...tests[name].map((s) => angleBetween(tablePosition(rows, s[0]), s.slice(1, 4) as Vec3) / DEG))
      expect(worst).toBeLessThanOrEqual(maxDeg * 1.02 + 1e-4)
    })
  }
  it('keeps the dwarf planets within 0.1 degrees', () => {
    for (const id of ['ceres', 'eris', 'haumea', 'makemake']) expect(tables[id].maxDeg, id).toBeLessThan(0.1)
  })
})
