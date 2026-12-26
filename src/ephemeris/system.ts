import { Body, GeoMoon, HelioVector } from 'astronomy-engine'
import satellites from '../data/generated/satellites.json' with { type: 'json' }
import { type Elements, type ElementTable, elementsToPosition, tablePosition } from './kepler.ts'
import { type SatelliteOrbit, poleBasis, satellitePosition } from './satellite.ts'
import { type SimMs, astroTime, jdTt } from './time.ts'
import { trackPosition } from './track.ts'
import { type YearlyRows, yearlyPosition } from './yearly.ts'
import { AU, TAU, type Vec3, add, eqToEcl, scale } from './vec.ts'

export interface SatelliteFit { naif: number; year?: number | null; by?: string | null; iau?: string | null; prov?: string | null; rmsKm: number; maxKm: number; maxDeg: number; ephemeris?: string; orbit: SatelliteOrbit }
export const SATELLITES = satellites as unknown as Record<string, SatelliteFit>

const PLANET: Record<string, Body> = {
  mercury: Body.Mercury, venus: Body.Venus, earth: Body.Earth, mars: Body.Mars, jupiter: Body.Jupiter,
  saturn: Body.Saturn, uranus: Body.Uranus, neptune: Body.Neptune, pluto: Body.Pluto,
}

/** Where a body's motion comes from. */
export type Motion =
  | { kind: 'origin' }
  | { kind: 'planet' }
  | { kind: 'luna' }
  | { kind: 'satellite' }
  | { kind: 'elements'; elements: Elements }
  | { kind: 'table'; table: ElementTable }
  | { kind: 'yearly'; rows: YearlyRows }
  | { kind: 'track'; rows: number[][] }
  /** A plain circle in a given plane, for places such as a point inside a ring. */
  | { kind: 'circle'; km: number; periodDays: number; pole: Vec3 }

export interface Mover { id: string; parent?: string; motion: Motion }

/** Position relative to the parent (the Sun when there is none), metres, J2000 ecliptic, geometric. */
export function relativePosition(m: Mover, ms: SimMs): Vec3 {
  switch (m.motion.kind) {
    case 'origin': return [0, 0, 0]
    case 'planet': {
      const v = HelioVector(PLANET[m.id], astroTime(ms))
      return scale(eqToEcl([v.x, v.y, v.z]), AU)
    }
    case 'luna': {
      const v = GeoMoon(astroTime(ms))
      return scale(eqToEcl([v.x, v.y, v.z]), AU)
    }
    case 'satellite': return scale(satellitePosition(SATELLITES[m.id].orbit, jdTt(ms)), 1000)
    case 'elements': return elementsToPosition(m.motion.elements, jdTt(ms))
    case 'table': return tablePosition(m.motion.table, jdTt(ms))
    case 'yearly': return scale(yearlyPosition(m.motion.rows, jdTt(ms)), 1000)
    case 'circle': {
      const [x, y] = poleBasis(m.motion.pole)
      const a = ((jdTt(ms) / m.motion.periodDays) % 1) * TAU, r = m.motion.km * 1000
      return [0, 1, 2].map((i) => r * (Math.cos(a) * x[i] + Math.sin(a) * y[i])) as Vec3
    }
    case 'track': return scale(trackPosition(m.motion.rows, jdTt(ms)), 1000)
  }
}

export function heliocentricPosition(m: Mover, ms: SimMs, find: (id: string) => Mover | undefined): Vec3 {
  const parent = m.parent ? find(m.parent) : undefined
  const r = relativePosition(m, ms)
  return parent ? add(heliocentricPosition(parent, ms, find), r) : r
}
