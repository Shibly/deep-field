import type { World } from '../engine/world.ts'
import { type AltAz, altAz, compass, constellationAt, localFrame, magnitude, raDecOf, riseSet } from '../ephemeris/observe.ts'
import { bodyOrientation } from '../engine/world.ts'
import { heliocentricPosition } from '../ephemeris/system.ts'
import { PLANETS_TESTED } from '../ephemeris/time.ts'
import { DEG, type Vec3, add, angleBetween, len, sub } from '../ephemeris/vec.ts'
import type { Place } from '../state/store.ts'
import { degrees, num } from '../ui/format.ts'
import type { Group, Line } from './describe.ts'
import { LUMINOSITY, SPECTRAL } from './skyfacts.ts'
import { type DeepSky, type SkyData, type Star, codeName, skyDirection } from './skydata.ts'

export const LY = 3.261564
const HYG = 'HYG Database 4.1, from Hipparcos and Gaia parallaxes', NGC = 'OpenNGC'
const COMPUTED = 'Computed here, checked against Astronomy Engine'

/** Clock time at a place: its time zone when known, else mean solar time. */
const formats = new Map<string, Intl.DateTimeFormat>()
export function localTime(ms: number, p: Place): string {
  if (p.zone) {
    let f = formats.get(p.zone)
    if (!f) formats.set(p.zone, (f = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: p.zone })))
    return f.format(ms)
  }
  return new Date(ms + (p.lon / 15) * 3_600_000).toISOString().slice(11, 16)
}
export const timeBasis = (p: Place) => (p.body !== 'earth' ? '' : p.zone ? `local time in ${p.name}` : 'mean solar time there')

export const lightYears = (pc: number) => { const ly = pc * LY; return ly >= 1e6 ? `${num(ly / 1e6, 3)} million light-years` : `${num(ly, ly < 100 ? 3 : 2)} light-years` }
export function hms(ra: number) { const h = ra / 15, m = (h % 1) * 60; return `${Math.floor(h)}h ${Math.floor(m)}m ${Math.floor((m % 1) * 60)}s` }
export function dms(d: number) { const a = Math.abs(d), m = (a % 1) * 60; return `${d < 0 ? '−' : '+'}${Math.floor(a)}° ${Math.floor(m)}′` }
export function arc(rad: number): string {
  const s = (rad / DEG) * 3600
  return s >= 3600 ? degrees(s / 3600, 1) : s >= 60 ? `${num(s / 60, 3)} arcminutes` : s >= 0.01 ? `${num(s, 3)} arcseconds` : 'under 0.01 arcseconds'
}

export interface Sighting extends AltAz { dir: Vec3; distance: number }
const find = (w: World) => (id: string) => w.states.get(id)?.body

/** Direction and distance of a body from a place, from exact positions. */
export function sight(w: World, id: string, ms: number, p: Place): Sighting | null {
  const b = w.states.get(id), g = w.states.get(p.body)
  if (!b || !g || id === p.body) return null
  const f = localFrame(bodyOrientation(g.body, g.rel, ms), g.body.radii, p)
  const d = sub(heliocentricPosition(b.body, ms, find(w)), add(heliocentricPosition(g.body, ms, find(w)), f.offset))
  return { ...altAz(d, f), dir: d, distance: len(d) }
}
export function sightFixed(w: World, x: { ra: number; dec: number }, ms: number, p: Place): Sighting | null {
  const g = w.states.get(p.body)
  if (!g) return null
  const d = skyDirection(x.ra, x.dec)
  return { ...altAz(d, localFrame(bodyOrientation(g.body, g.rel, ms), g.body.radii, p)), dir: d, distance: Infinity }
}

export const whereText = (a: AltAz) => (a.alt < 0 ? 'Below the horizon' : a.alt > 80 ? 'Almost overhead' : `${Math.round(a.alt)}° up in the ${compass(a.az)}`)

function risingLines(target: Parameters<typeof riseSet>[0], ms: number, p: Place, alt: number): Line[] {
  if (p.body !== 'earth') return []
  const r = riseSet(target, ms, p)
  if (!r) return []
  const at = (t: number) => localTime(t, p) + (t - ms > 86_400_000 * 0.9 ? ' tomorrow' : '')
  const src = 'Astronomy Engine, with refraction at the horizon'
  if (!r.rise && !r.set) return [{ label: alt > 0 ? 'Never sets today' : 'Never rises here today', value: alt > 0 ? `Highest at ${at(r.high!)}` : '—', source: src }]
  const rows: [number | null, string, string][] = [[r.rise, 'Rises', ''], [r.high, 'Highest', `, ${Math.round(r.highAlt)}°`], [r.set, 'Sets', '']]
  return rows.filter((x) => x[0] !== null && (x[1] !== 'Highest' || r.highAlt > 0)).sort((a, b) => a[0]! - b[0]!).map(([t, label, more]) => ({ label, value: `${at(t!)}${more}`, source: src }))
}

/** How hard something is to see, for a magnitude under a dark sky. */
export function visibility(mag: number): string {
  return mag < -3 ? 'Outshines every star' : mag < 1 ? 'Bright, easy to see' : mag < 4 ? 'Visible to the eye' : mag < 6.2 ? 'Faint, needs a dark sky' : mag < 10 ? 'Needs binoculars or a small telescope' : mag < 14 ? 'Needs a telescope' : 'Needs a large telescope'
}

export function skyGroup(w: World, id: string, ms: number, p: Place, data: SkyData | null): Group | null {
  const s = sight(w, id, ms, p)
  if (!s) return null
  const b = w.get(id)
  const { ra, dec } = raDecOf(s.dir), con = constellationAt(ra, dec)
  const m = magnitude(id, ms)
  const toSun = sight(w, 'sun', ms, p)
  const size = 2 * Math.asin(Math.min(1, (b.body.radii[0] * 1000) / s.distance))
  const lines: Line[] = [
    { label: 'Now', value: whereText(s), source: COMPUTED },
    ...risingLines(id, ms, p, s.alt),
    ...(m && p.body === 'earth' ? [{ label: 'Brightness', value: `Magnitude ${num(m.mag, 2).replace('-', '−')}`, source: 'Astronomy Engine', help: id === 'sun' ? 'Never look at it without a proper filter' : visibility(m.mag) }] : []),
    ...(m && p.body === 'earth' && id !== 'sun' ? [{ label: 'Lit part', value: `${Math.round(m.lit * 100)}%`, source: 'Astronomy Engine' }] : []),
    { label: 'Width', value: arc(size), source: COMPUTED, ...(size > 5e-3 && size < 2e-2 && { help: 'The Moon and Sun are about half a degree' }) },
    ...(id !== 'sun' && toSun ? [{ label: 'Angle from the Sun', value: degrees(angleBetween(s.dir, toSun.dir) / DEG, 0), source: COMPUTED }] : []),
    { label: 'Constellation', value: data?.con.get(con)?.name ?? con, source: 'IAU boundaries' },
    { label: 'Right ascension', value: hms(ra), source: COMPUTED }, { label: 'Declination', value: dms(dec), source: COMPUTED },
  ]
  return { id: 'sky', title: `In the sky from ${p.name.replace(/^The /, 'the ')}`, lines, note: [p.body === 'earth' && `Times are ${timeBasis(p)}.`, 'Coordinates are for the year 2000 equator.', (ms < PLANETS_TESTED[0] || ms > PLANETS_TESTED[1]) && 'So far from today these are extrapolated.'].filter(Boolean).join(' ') }
}

export function fixedSky(w: World, x: { ra: number; dec: number }, ms: number, p: Place): Group | null {
  const s = sightFixed(w, x, ms, p)
  if (!s) return null
  return { id: 'sky', title: `In the sky from ${p.name.replace(/^The /, 'the ')}`, lines: [{ label: 'Now', value: whereText(s), source: COMPUTED }, ...risingLines(x, ms, p, s.alt)], note: p.body === 'earth' ? `Times are ${timeBasis(p)}.` : undefined }
}

/** Temperature from colour, Ballesteros 2012. */
const temperature = (bv: number) => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62))

export function starType(s: Star): string {
  const kind = SPECTRAL[s.spect.replace(/^s?d(?=[A-Z])/, '')[0]] ? LUMINOSITY.find(([r]) => r.test(s.spect.slice(1)))?.[1] : undefined
  return kind ?? 'Star'
}
export function starLines(s: Star): Line[] {
  const abs = s.distPc ? s.mag - 5 * Math.log10(s.distPc) + 5 : null
  const letter = s.spect.replace(/^s?d(?=[A-Z])/, '')[0]
  const T = temperature(s.bv)
  return [
    { label: 'Distance', value: s.distPc ? lightYears(s.distPc) : 'Not measured well enough', source: HYG, ...(s.distPc && s.distPc > 100 && { basis: 'estimated' as const }) },
    { label: 'Brightness', value: `Magnitude ${s.mag.toFixed(2).replace('-', '−')}`, source: HYG, help: visibility(s.mag) },
    ...(abs !== null ? [{ label: 'True brightness', value: `${num(10 ** ((4.83 - abs) / 2.5), 2)} × the Sun`, source: 'Computed from magnitude and distance', basis: 'estimated' as const, help: 'In visible light' }, { label: 'Absolute magnitude', value: abs.toFixed(2).replace('-', '−'), source: 'Computed from magnitude and distance' }] : []),
    ...(s.spect ? [{ label: 'Spectral type', value: s.spect, source: HYG, help: SPECTRAL[letter] }] : []),
    { label: 'Surface temperature', value: `${num(Math.round(T / 100) * 100 - 273, 2)} °C`, source: 'Estimated from colour, Ballesteros 2012', basis: 'estimated' },
    { label: 'Colour index', value: `B−V ${s.bv.toFixed(2).replace('-', '−')}`, source: HYG, help: 'Below 0 is blue, above 1.4 is red' },
    { label: 'Motion across the sky', value: `${num(Math.hypot(s.pmRa, s.pmDec) / 1000, 3)} arcseconds a year`, source: HYG },
    { label: 'Right ascension', value: hms(s.ra), source: HYG }, { label: 'Declination', value: dms(s.dec), source: HYG },
  ]
}
export function deepLines(d: DeepSky): Line[] {
  const wide = d.major && d.distPc ? 2 * Math.tan(((d.major / 60) * DEG) / 2) * d.distPc : null
  return [
    { label: 'Distance', value: d.distPc ? lightYears(d.distPc) : 'No reliable figure', source: d.distFrom === 'redshift' ? 'Computed from its redshift, 70 km/s per megaparsec' : d.distPc ? 'Published distance, by way of Wikidata' : undefined, ...(d.distPc && { basis: d.distFrom === 'redshift' ? 'modelled' as const : 'estimated' as const }) },
    ...(wide ? [{ label: 'True width', value: lightYears(wide), source: 'Computed from apparent size and distance', basis: 'estimated' as const }] : []),
    ...(d.mag !== null ? [{ label: 'Brightness', value: `Magnitude ${d.mag.toFixed(1).replace('-', '−')}`, source: NGC, help: visibility(d.mag + (d.kind === 'galaxy' || d.kind === 'nebula' ? 1 : 0)) }] : []),
    ...(d.major ? [{ label: 'Size in the sky', value: `${num(d.major, 3)}${d.minor && d.minor !== d.major ? ` × ${num(d.minor, 3)}` : ''} arcminutes`, source: NGC, help: 'The Moon is about 31 across' }] : []),
    ...(d.hubble ? [{ label: 'Hubble type', value: d.hubble, source: NGC }] : []), ...(d.redshift && d.kind === 'galaxy' ? [{ label: 'Redshift', value: d.redshift.toFixed(5).replace('-', '−'), source: NGC, help: d.redshift < 0 ? 'Negative: it is coming closer' : undefined }] : []),
    { label: 'Right ascension', value: hms(d.ra), source: NGC }, { label: 'Declination', value: dms(d.dec), source: NGC }, { label: 'Catalogue number', value: codeName(d), source: NGC },
  ]
}

/** Moment nearest to `ms`, within half a day, when all targets stand clear of the horizon in a dark sky. */
export function bestView(w: World, ids: string[], ms: number, p: Place): number | null {
  for (let i = 0; i <= 48; i++) for (const s of i ? [1, -1] : [1]) {
    const t = ms + s * i * 15 * 60_000
    if ((sight(w, 'sun', t, p)?.alt ?? 0) < -7 && ids.every((id) => (sight(w, id, t, p)?.alt ?? -90) > 7)) return t
  }
  return null
}
