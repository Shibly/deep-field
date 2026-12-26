import { AU, type Vec3, add, len, scale } from '../ephemeris/vec.ts'

/** Scene unit: one million kilometres. */
export const UNIT = 1e9
export const AU_UNITS = AU / UNIT
const EARTH_KM = 6378.137

export type ScaleMode = 'scientific' | 'exploration' | 'cinematic'

/**
 * One family of functions covers all three modes, so a change of mode is a smooth morph.
 *   drawn radius   = radius1 * (R / R_earth) ^ radiusPower
 *   drawn orbit    = (r / 1 au) ^ distancePower, along the true direction
 *   drawn moon gap = true gap in parent radii up to `moonKnee`, compressed by `moonPower` beyond
 * With every power equal to 1 and the true Earth radius this is exactly the real Solar System.
 */
export interface ScaleParams {
  radius1: number
  radiusPower: number
  distancePower: number
  moonPower: number
}

const TRUE_RADIUS1 = (EARTH_KM * 1000) / UNIT

export const SCALES: Record<ScaleMode, ScaleParams> = {
  scientific: { radius1: TRUE_RADIUS1, radiusPower: 1, distancePower: 1, moonPower: 1 },
  exploration: { radius1: 0.012 * AU_UNITS, radiusPower: 0.5, distancePower: 0.62, moonPower: 0.4 },
  cinematic: { radius1: 0.032 * AU_UNITS, radiusPower: 0.45, distancePower: 0.5, moonPower: 0.22 },
}

/** Distances inside this many parent radii stay true to the drawn planet, so moons sit correctly in rings. */
export const MOON_KNEE = 3

export function mixScale(a: ScaleParams, b: ScaleParams, t: number): ScaleParams {
  const m = (x: number, y: number) => x + (y - x) * t
  return {
    radius1: Math.exp(m(Math.log(a.radius1), Math.log(b.radius1))),
    radiusPower: m(a.radiusPower, b.radiusPower),
    distancePower: m(a.distancePower, b.distancePower),
    moonPower: m(a.moonPower, b.moonPower),
  }
}

/** Drawn radius in scene units for a true radius in km. */
export const drawnRadius = (s: ScaleParams, km: number) => s.radius1 * (km / EARTH_KM) ** s.radiusPower

/** Drawn heliocentric distance in scene units for a true one in metres. */
export const drawnDistance = (s: ScaleParams, metres: number) => AU_UNITS * (metres / AU) ** s.distancePower

/** Drawn gap between a moon and its parent, scene units. */
export function drawnMoonDistance(s: ScaleParams, metres: number, parentKm: number): number {
  const x = metres / (parentKm * 1000)
  const y = x <= MOON_KNEE ? x : MOON_KNEE * (x / MOON_KNEE) ** s.moonPower
  return y * drawnRadius(s, parentKm)
}

/** Maps a true offset (metres, J2000 ecliptic) to a drawn one, keeping its direction. */
export function drawnOffset(s: ScaleParams, r: Vec3, parentKm?: number): Vec3 {
  const d = len(r)
  if (d === 0) return [0, 0, 0]
  return scale(r, (parentKm === undefined ? drawnDistance(s, d) : drawnMoonDistance(s, d, parentKm)) / d)
}

export const drawnPosition = (s: ScaleParams, r: Vec3, parent?: { position: Vec3; km: number }): Vec3 =>
  parent ? add(parent.position, drawnOffset(s, r, parent.km)) : drawnOffset(s, r)

export const isTrueScale = (s: ScaleParams) => s.distancePower === 1 && s.radiusPower === 1
