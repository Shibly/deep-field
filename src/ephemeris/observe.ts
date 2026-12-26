import { type AstroTime, Body as AeBody, Constellation, DefineStar, Illumination, Observer, SearchAltitude, SearchHourAngle, SearchRiseSet } from 'astronomy-engine'
import type { Orientation } from './rotation.ts'
import { astroTime, msFromJdUt } from './time.ts'
import { DEG, J2000, type Vec3, add, cross, dot, eclToEq, norm, scale, toRaDec, wrapTau } from './vec.ts'

/** A place to stand. Latitude and longitude are geodetic, east positive, in degrees. */
export interface Spot { lat: number; lon: number }

/** Local directions in the ecliptic frame, and the spot's offset from the body's centre in metres. */
export interface LocalFrame { up: Vec3; north: Vec3; east: Vec3; offset: Vec3 }

export function localFrame(o: Orientation, radiiKm: [number, number, number], spot: Spot): LocalFrame {
  const lat = Math.max(-89.99, Math.min(89.99, spot.lat)) * DEG, lon = spot.lon * DEG
  const mix = (x: number, y: number, z: number): Vec3 => add(add(scale(o.x, x), scale(o.y, y)), scale(o.z, z))
  const up = mix(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat))
  const east = norm(mix(-Math.sin(lon), Math.cos(lon), 0)), north = cross(up, east)
  // Geodetic latitude on an ellipsoid of revolution.
  const a = radiiKm[0] * 1000, c = radiiKm[2] * 1000, e2 = 1 - (c * c) / (a * a), n = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2)
  return { up, north, east, offset: mix(n * Math.cos(lat) * Math.cos(lon), n * Math.cos(lat) * Math.sin(lon), n * (1 - e2) * Math.sin(lat)) }
}

export interface AltAz { alt: number; az: number }
/** Height above the horizon and compass bearing (north 0, east 90), in degrees, without refraction. */
export function altAz(dir: Vec3, f: LocalFrame): AltAz {
  const d = norm(dir)
  return { alt: Math.asin(Math.max(-1, Math.min(1, dot(d, f.up)))) / DEG, az: wrapTau(Math.atan2(dot(d, f.east), dot(d, f.north))) / DEG }
}
export const fromAltAz = (alt: number, az: number, f: LocalFrame): Vec3 => {
  const a = alt * DEG, z = az * DEG
  return add(add(scale(f.north, Math.cos(a) * Math.cos(z)), scale(f.east, Math.cos(a) * Math.sin(z))), scale(f.up, Math.sin(a)))
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
export const compass = (az: number) => COMPASS[Math.round((((az % 360) + 360) % 360) / 45) % 8]

export const raDecOf = (dirEcl: Vec3): { ra: number; dec: number } => { const [ra, dec] = toRaDec(eclToEq(dirEcl)); return { ra: ra / DEG, dec: dec / DEG } }
/** IAU three-letter code of the constellation that holds a J2000 position. */
export const constellationAt = (raDeg: number, decDeg: number) => Constellation(raDeg / 15, decDeg).symbol

const AE: Record<string, AeBody> = { sun: AeBody.Sun, moon: AeBody.Moon, mercury: AeBody.Mercury, venus: AeBody.Venus, mars: AeBody.Mars, jupiter: AeBody.Jupiter, saturn: AeBody.Saturn, uranus: AeBody.Uranus, neptune: AeBody.Neptune, pluto: AeBody.Pluto }
export const OBSERVABLE = Object.keys(AE)
const msOf = (t: AstroTime | null) => (t ? msFromJdUt(t.ut + J2000) : null)

/** Anything whose rising can be worked out: a body id, or a fixed direction. */
export type SkyTarget = string | { ra: number; dec: number }
function resolve(t: SkyTarget): AeBody | null {
  if (typeof t === 'string') return AE[t] ?? null
  DefineStar(AeBody.Star1, t.ra / 15, t.dec, 1000)
  return AeBody.Star1
}

export interface RiseSet { rise: number | null; set: number | null; high: number | null; highAlt: number }
/** Next rising, setting and highest point after `ms`, seen from Earth. Rising and setting include refraction. */
export function riseSet(target: SkyTarget, ms: number, spot: Spot): RiseSet | null {
  const b = resolve(target)
  if (!b) return null
  const at = astroTime(ms), o = new Observer(spot.lat, spot.lon, 0)
  const top = SearchHourAngle(b, o, 0, at)
  return { rise: msOf(SearchRiseSet(b, o, +1, at, 1.1)), set: msOf(SearchRiseSet(b, o, -1, at, 1.1)), high: msOf(top.time), highAlt: top.hor.altitude }
}

/** When the sky is next fully dark, or null where it stays light through the night. */
export function nextDark(ms: number, spot: Spot, depression = 18): number | null {
  return msOf(SearchAltitude(AeBody.Sun, new Observer(spot.lat, spot.lon, 0), -1, astroTime(ms), 1.1, -depression))
}

export function magnitude(id: string, ms: number): { mag: number; lit: number } | null {
  if (!AE[id] || id === 'pluto') return null
  const i = Illumination(AE[id], astroTime(ms))
  return { mag: i.mag, lit: i.phase_fraction }
}

/** Share of the Sun's disc that stays visible with the Moon in front, from their angular radii and separation. */
export function sunShowing(sun: number, moon: number, apart: number): number {
  if (apart >= sun + moon) return 1
  if (apart <= Math.abs(sun - moon)) return moon >= sun ? 0 : 1 - (moon / sun) ** 2
  const a = Math.acos((apart * apart + sun * sun - moon * moon) / (2 * apart * sun)), b = Math.acos((apart * apart + moon * moon - sun * sun) / (2 * apart * moon))
  const lens = sun * sun * (a - Math.sin(2 * a) / 2) + moon * moon * (b - Math.sin(2 * b) / 2)
  return 1 - lens / (Math.PI * sun * sun)
}
