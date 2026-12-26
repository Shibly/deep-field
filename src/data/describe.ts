import { type Orbit, currentOrbit } from '../engine/orbits.ts'
import { type BodyState, type World, orbitPeriod } from '../engine/world.ts'
import { heliocentricPosition } from '../ephemeris/system.ts'
import { MOONS_TESTED, PLANETS_TESTED } from '../ephemeris/time.ts'
import { AU, type Vec3, cross, len, sub } from '../ephemeris/vec.ts'
import { celsius, degrees, distance, duration, km, lightTime, num, sci } from '../ui/format.ts'
import { type Physical, type Quantity, axialTilt, physical, positionNote, rotationHours } from './derive.ts'
import { FACTS, type Basis } from './facts.ts'

export interface Line { label: string; value: string; basis?: Basis; source?: string; help?: string }
export interface Group { id: string; title: string; lines: Line[]; note?: string }

const JPL = 'Computed here from the orbit, checked against JPL Horizons'
const FACT_SHEET = 'NASA planetary fact sheets and mission results'
const q = (label: string, x: Quantity | null | undefined, f: (v: number) => string, help?: string): Line[] => (x ? [{ label, value: f(x.value), basis: x.basis, source: x.source, help }] : [])

export function velocityOf(world: World, s: BodyState, ms: number): Vec3 {
  const h = s.parent ? 5_000 : 60_000
  const at = (t: number) => heliocentricPosition(s.body, t, (id) => world.states.get(id)?.body)
  const a = at(ms - h), b = at(ms + h)
  return sub(b, a).map((x) => (x * 1000) / (2 * h)) as Vec3
}

/** Exact place and motion at `ms`, never the simplified ones shown while time runs very fast. */
export function liveLines(world: World, s: BodyState, ms: number): Group {
  const find = (id: string) => world.states.get(id)?.body
  const pos = heliocentricPosition(s.body, ms, find)
  const earth = world.get('earth')
  const lines: Line[] = []
  if (s.body.kind !== 'star') lines.push({ label: 'From the Sun', value: distance(len(pos)), source: JPL })
  if (s.parent) lines.push({ label: `From ${s.parent.body.name}`, value: distance(len(sub(pos, heliocentricPosition(s.parent.body, ms, find)))), source: JPL })
  if (s.body.id !== 'earth' && s.parent?.body.id !== 'earth') {
    const d = len(sub(pos, heliocentricPosition(earth.body, ms, find)))
    lines.push({ label: 'From Earth', value: distance(d), source: JPL }, { label: 'Light reaches Earth in', value: lightTime(d), source: JPL })
  } else if (s.body.id === 'moon') lines.push({ label: 'Light reaches Earth in', value: lightTime(len(sub(pos, heliocentricPosition(earth.body, ms, find)))), source: JPL })
  if (s.body.kind !== 'star') lines.push({ label: 'Speed around the Sun', value: `${num(len(velocityOf(world, s, ms)) / 1000, 4)} km/s`, source: JPL })
  return { id: 'now', title: 'Right now', lines, note: s.body.kind === 'star' ? undefined : positionNote(s.body, ms, s.body.kind === 'moon' && s.body.id !== 'moon' ? MOONS_TESTED : PLANETS_TESTED) }
}

function sizeLines(p: Physical, unknown?: boolean): Line[] {
  if (unknown) return [{ label: 'Diameter', value: 'Not measured', help: 'Drawn 4 km wide' }]
  if (p.round) return q('Mean diameter', p.size, (v) => `${num(v, 6)} km`)
  return q('Size', p.size, () => p.axes.map((a) => num(a, 3)).join(' × ') + ' km')
}

export function physicalLines(s: BodyState, orbit: Orbit | null): Group {
  const b = s.body, p = physical(b), f = FACTS[b.id]
  const spin = rotationHours(b, orbit?.periodDays)
  const lines: Line[] = [
    ...(b.kind === 'probe' ? [] : sizeLines(p, b.sizeUnknown)),
    ...q('Mass', p.mass, (v) => `${sci(v)} kg`), ...q('Density', p.density, (v) => `${num(v / 1000, 3)} g/cm³`, 'Water is 1, iron nearly 8'),
    ...q('Surface gravity', p.gravity, (v) => (v < 0.01 ? `${sci(v, 2)} m/s²` : `${num(v, 3)} m/s²`), 'Earth’s is 9.8'), ...q('Escape velocity', p.escape, (v) => (v < 0.1 ? `${num(v * 1000, 2)} m/s` : `${num(v, 3)} km/s`)),
    ...q('Rotation', spin, (v) => `${duration(Math.abs(v) * 3600, 4)}${v < 0 ? ', backward' : ''}`, 'Measured against the stars'),
  ]
  if (orbit && spin && spin.basis === 'measured' && b.kind === 'planet') {
    // Sunrise to sunrise, which differs from the spin because the planet also moves around the Sun.
    const day = 1 / (1 / spin.value - 1 / (orbit.periodDays * 24))
    lines.push({ label: 'Sunrise to sunrise', value: duration(Math.abs(day) * 3600, 4), source: 'Computed from rotation and orbit' })
  }
  if (orbit) { const t = axialTilt(b, s.orientation, normalOf(orbit)); if (t !== null) lines.push({ label: 'Axial tilt', value: degrees(t), source: 'IAU pole direction against the orbit' }) }
  const T = f?.temperature
  if (T) {
    const value = [T.mean !== undefined && `${celsius(T.mean)}`, T.min !== undefined && T.max !== undefined ? `${T.mean !== undefined ? ' (' : ''}${celsius(T.min)} to ${celsius(T.max)}${T.mean !== undefined ? ')' : ''}` : T.max !== undefined && ` (up to ${celsius(T.max)})`].filter(Boolean).join('')
    lines.push({ label: T.at ? `Temperature, ${T.at}` : 'Temperature', value, basis: T.basis, source: FACT_SHEET })
  }
  if (f?.surface) lines.push({ label: 'Made of', value: f.surface, source: FACT_SHEET })
  if (b.small?.albedo) lines.push({ label: 'Reflects', value: `${num(b.small.albedo * 100, 2)}% of sunlight`, source: 'JPL Small-Body Database' })
  if (b.small?.spec) lines.push({ label: 'Spectral type', value: b.small.spec, source: 'JPL Small-Body Database' })
  return { id: 'physical', title: 'Size and make-up', lines }
}

const normalOf = (o: Orbit): Vec3 => cross(o.toPeri, o.ahead)

/** Days for one whole orbit, timed over a real lap where the path is known rather than read off the orbit of this moment. */
export function lapDays(s: BodyState, o: Orbit, ms: number): number {
  return Number.isFinite(o.periodDays) ? (s.body.motion.kind === 'elements' || s.body.motion.kind === 'table' ? o.periodDays : (orbitPeriod(s.body, ms, o.periodDays * 86_400_000) || 0) / 86_400_000 || o.periodDays) : Infinity
}

export function orbitLines(s: BodyState, o: Orbit, ms: number): Group {
  const sun = !s.parent, around = s.parent ? s.parent.body.name : 'the Sun'
  const far = sun ? 'Farthest from the Sun' : `Farthest from ${around}`, near = sun ? 'Closest to the Sun' : `Closest to ${around}`
  const d = (m: number) => (sun ? `${num(m / AU, 5)} au` : km(m))
  // Timed over real laps where the motion allows, since the momentary ellipse wobbles.
  const lap = lapDays(s, o, ms)
  const src = s.body.motion.kind === 'elements' ? 'JPL Small-Body Database elements' : JPL
  const L = (label: string, value: string, help?: string): Line => ({ label, value, source: src, help })
  return {
    id: 'orbit', title: `Orbit around ${around}`, note: 'The ellipse that fits its motion at this moment, measured from Earth’s orbital plane of the year 2000. It shifts slightly as other bodies pull.',
    lines: [
      L('One orbit', Number.isFinite(lap) ? duration(lap * 86_400, 5) : 'Never returns'), L('Average distance', o.a > 0 ? d(o.a) : '—', 'Semi-major axis'), L(near, d(o.q)), ...(Number.isFinite(o.Q) ? [L(far, d(o.Q))] : []),
      L('Eccentricity', o.e.toFixed(4), '0 is a circle; 1 is no longer closed'), L('Inclination', degrees(o.incDeg, 2)), L('Ascending node', degrees(o.nodeDeg, 2)), L('Argument of periapsis', degrees(o.periDeg, 2)), L('True anomaly', degrees(o.trueAnomalyDeg, 1), 'Angle travelled since the closest point'),
      L(sun ? 'Orbital speed' : `Speed around ${around}`, `${num(o.speed / 1000, 4)} km/s`),
    ],
  }
}

/** All figures for a body, for the panel and for its filter. */
export function describe(world: World, s: BodyState, ms: number): { live: Group; physical: Group; orbit: Group | null; osculating: Orbit | null } {
  const o = s.body.kind === 'star' || s.body.kind === 'probe' ? null : currentOrbit(s, ms)
  return { live: liveLines(world, s, ms), physical: physicalLines(s, o), orbit: o && orbitLines(s, o, ms), osculating: o }
}
