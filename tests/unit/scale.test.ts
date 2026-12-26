import { describe, expect, it } from 'vitest'
import { CORE_BODIES } from '../../src/data/bodies.ts'
import { SCALES, UNIT, drawnDistance, drawnMoonDistance, drawnOffset, drawnRadius, mixScale } from '../../src/engine/scale.ts'
import { SATELLITES } from '../../src/ephemeris/system.ts'
import { AU, angleBetween, len } from '../../src/ephemeris/vec.ts'

const A = { mercury: 0.387, venus: 0.723, earth: 1, mars: 1.524, jupiter: 5.203, saturn: 9.537, uranus: 19.19, neptune: 30.07, pluto: 39.48 }

describe('scale modes', () => {
  it('scientific scale is the identity', () => {
    const s = SCALES.scientific
    expect(drawnRadius(s, 71492) * UNIT).toBeCloseTo(71492000, 3)
    expect(drawnDistance(s, 3 * AU) * UNIT).toBeCloseTo(3 * AU, 0)
    expect(drawnMoonDistance(s, 384400e3, 6378) * UNIT).toBeCloseTo(384400e3, 0)
  })

  for (const mode of ['exploration', 'cinematic'] as const) {
    it(`${mode} keeps the order of the planets and room between neighbouring systems`, () => {
      const s = SCALES[mode]
      const list = Object.entries(A).map(([id, a]) => ({ id, d: drawnDistance(s, a * AU), r: drawnRadius(s, CORE_BODIES.find((b) => b.id === id)!.radii[0]) }))
      expect(list[0].d).toBeGreaterThan(drawnRadius(s, 695700) * 1.5)
      for (let i = 1; i < list.length; i++) expect(list[i].d - list[i - 1].d, list[i].id).toBeGreaterThan((list[i].r + list[i - 1].r) * 1.5)
    })

    it(`${mode} keeps moons outside their planet and in order`, () => {
      const s = SCALES[mode]
      for (const b of CORE_BODIES.filter((x) => x.parent)) {
        const parent = CORE_BODIES.find((p) => p.id === b.parent)!
        const a = b.id === 'moon' ? 384400 : SATELLITES[b.id].orbit.a
        expect(drawnMoonDistance(s, a * 1000, parent.radii[0]), b.id).toBeGreaterThan(drawnRadius(s, parent.radii[0]) + drawnRadius(s, b.radii[0]))
      }
      expect(drawnMoonDistance(s, 2e9, 60000)).toBeGreaterThan(drawnMoonDistance(s, 1e9, 60000))
    })

    it(`${mode} preserves direction`, () => {
      const v: [number, number, number] = [3e11, -2e11, 4e10]
      expect(angleBetween(v, drawnOffset(SCALES[mode], v))).toBeLessThan(1e-12)
    })
  }

  it('morphs between modes without jumps', () => {
    let last = 0
    for (let t = 0; t <= 1; t += 0.02) {
      const d = len(drawnOffset(mixScale(SCALES.cinematic, SCALES.scientific, t), [AU * 30, 0, 0]))
      expect(d).toBeGreaterThan(last)
      last = d
    }
  })
})
