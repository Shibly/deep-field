import {
  Body, Elongation, EclipseKind, GeoVector, Illumination, MakeTime, NextGlobalSolarEclipse, NextLunarEclipse, NextTransit, SearchGlobalSolarEclipse, SearchLunarEclipse, SearchMaxElongation, SearchRelativeLongitude, SearchTransit, Seasons,
  type AstroTime,
} from 'astronomy-engine'
import { jdUt, msFromCalendar, msFromJdUt } from './time.ts'
import { DEG, J2000, type Vec3, angleBetween, eqToEcl, wrapTau } from './vec.ts'

export type EventKind = 'solar-eclipse' | 'lunar-eclipse' | 'transit' | 'opposition' | 'conjunction' | 'close' | 'elongation' | 'alignment' | 'season'

export interface SkyEvent {
  id: string
  kind: EventKind
  ms: number
  title: string
  /** What happens and what can be seen, in a sentence or two. */
  text: string
  /** Bodies involved, Earth left out. */
  bodies: string[]
  /** Start and end, when the event has them. */
  from?: number
  to?: number
  /** Where the Moon's shadow falls most directly. */
  lat?: number
  lon?: number
}

const msOf = (t: AstroTime) => msFromJdUt(t.ut + J2000)
const at = (ms: number) => MakeTime(jdUt(ms) - J2000)
const DAY = 86_400_000
const NAME: Record<string, Body> = { mercury: Body.Mercury, venus: Body.Venus, mars: Body.Mars, jupiter: Body.Jupiter, saturn: Body.Saturn, uranus: Body.Uranus, neptune: Body.Neptune }
const title = (id: string) => id[0].toUpperCase() + id.slice(1)
const fixed = (x: number, d = 0) => x.toFixed(d).replace('-', '−')
const minutes = (m: number) => (m < 90 ? `${Math.round(m)} minutes` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`)
const place = (lat: number, lon: number) => `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? 'W' : 'E'}`

const geo = (id: string, ms: number): Vec3 => { const v = GeoVector(NAME[id], at(ms), true); return [v.x, v.y, v.z] }
const sun = (ms: number): Vec3 => { const v = GeoVector(Body.Sun, at(ms), true); return [v.x, v.y, v.z] }

/** Narrows a minimum known to lie between a and b. */
function lowest(f: (ms: number) => number, a: number, b: number, tolerance = 30_000): number {
  const g = (Math.sqrt(5) - 1) / 2
  let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d)
  while (b - a > tolerance) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c) } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d) }
  }
  return (a + b) / 2
}

/** Local minima of a sampled curve that fall inside the year. */
function dips(values: number[], start: number, step: number, below: number): number[] {
  const out: number[] = []
  for (let i = 1; i < values.length - 1; i++) if (values[i] < values[i - 1] && values[i] <= values[i + 1] && values[i] < below) out.push(start + i * step)
  return out
}

const where = (id: string, ms: number) => {
  const e = Elongation(NAME[id], at(ms))
  return e.elongation < 11 ? 'Too close to the Sun in the sky to be seen easily.' : e.visibility === 'morning' ? 'Look before sunrise.' : e.elongation > 150 ? 'Visible most of the night.' : 'Look after sunset.'
}

function eclipses(from: number, to: number): SkyEvent[] {
  const out: SkyEvent[] = []
  for (let e = SearchGlobalSolarEclipse(at(from)); msOf(e.peak) < to; e = NextGlobalSolarEclipse(e.peak)) {
    const ms = msOf(e.peak), kind = e.kind === EclipseKind.Total ? 'Total' : e.kind === EclipseKind.Annular ? 'Annular' : 'Partial'
    const spot = e.latitude !== undefined && e.longitude !== undefined ? place(e.latitude, e.longitude) : ''
    out.push({
      id: `solar-${Math.round(ms / 3_600_000)}`, kind: 'solar-eclipse', ms, title: `${kind} solar eclipse`, bodies: ['sun', 'moon'], from: ms - 3 * 3_600_000, to: ms + 3 * 3_600_000, lat: e.latitude, lon: e.longitude,
      text: kind === 'Total' ? `The Moon covers the whole Sun along a narrow track. The shadow falls most directly at ${spot}.`
        : kind === 'Annular' ? `The Moon is too far away to cover the Sun, so a bright ring stays visible along the track. The middle of it is at ${spot}.`
          : 'The Moon’s dark inner shadow misses Earth. Places near one of the poles see part of the Sun covered.',
    })
  }
  for (let e = SearchLunarEclipse(at(from)); msOf(e.peak) < to; e = NextLunarEclipse(e.peak)) {
    const ms = msOf(e.peak), kind = e.kind === EclipseKind.Total ? 'Total' : e.kind === EclipseKind.Partial ? 'Partial' : 'Penumbral'
    out.push({
      id: `lunar-${Math.round(ms / 3_600_000)}`, kind: 'lunar-eclipse', ms, title: `${kind} lunar eclipse`, bodies: ['moon'], from: ms - e.sd_penum * 60_000, to: ms + e.sd_penum * 60_000,
      text: kind === 'Total' ? `The Moon is fully inside Earth’s shadow for ${minutes(e.sd_total * 2)} and turns copper red. Everyone on the night side of Earth can see it.`
        : kind === 'Partial' ? `Earth’s dark shadow crosses part of the Moon for ${minutes(e.sd_partial * 2)}. Everyone on the night side of Earth can see it.`
          : 'The Moon passes through the outer part of Earth’s shadow and dims so slightly that it is easy to miss.',
    })
  }
  return out
}

function transits(from: number, to: number): SkyEvent[] {
  const out: SkyEvent[] = []
  for (const id of ['mercury', 'venus']) {
    for (let t = SearchTransit(NAME[id], at(from)); msOf(t.peak) < to; t = NextTransit(NAME[id], t.finish)) {
      const ms = msOf(t.peak)
      out.push({
        id: `transit-${id}-${Math.round(ms / 3_600_000)}`, kind: 'transit', ms, title: `${title(id)} crosses the Sun`, bodies: [id, 'sun'], from: msOf(t.start), to: msOf(t.finish),
        text: `${title(id)} passes between Earth and the Sun and shows as a small black dot on its face for ${minutes((msOf(t.finish) - msOf(t.start)) / 60_000)}. ${id === 'venus' ? 'It happens only twice in more than a century.' : 'It happens about 13 times a century.'}`,
      })
    }
  }
  return out
}

function oppositions(from: number, to: number): SkyEvent[] {
  const out: SkyEvent[] = []
  const each = (id: string, lon: number, make: (ms: number) => Omit<SkyEvent, 'id' | 'ms'>) => {
    for (let ms = msOf(SearchRelativeLongitude(NAME[id], lon, at(from))); ms < to; ms = msOf(SearchRelativeLongitude(NAME[id], lon, at(ms + 20 * DAY)))) out.push({ ...make(ms), id: `${lon ? 'sun' : 'opposition'}-${id}-${Math.round(ms / DAY)}`, ms })
  }
  for (const id of ['mars', 'jupiter', 'saturn', 'uranus', 'neptune']) {
    each(id, 0, (ms) => {
      const i = Illumination(NAME[id], at(ms))
      const seen = i.mag < 5 ? 'Bright enough for the eye alone.' : i.mag < 6 ? 'Just visible to the eye from a very dark place.' : 'A telescope or good binoculars are needed.'
      return { kind: 'opposition', title: `${title(id)} at opposition`, bodies: [id], text: `Earth passes between ${title(id)} and the Sun. The planet is up all night at magnitude ${fixed(i.mag, 1)}, ${i.geo_dist.toFixed(2)} au away. ${seen}` }
    })
    each(id, 180, () => ({ kind: 'conjunction', title: `${title(id)} behind the Sun`, bodies: [id, 'sun'], text: `${title(id)} is on the far side of the Sun and hidden in its glare for some weeks.${id === 'mars' ? ' Commands to spacecraft at Mars are paused until it clears.' : ''}` }))
  }
  for (const id of ['mercury', 'venus']) {
    each(id, 0, () => ({ kind: 'conjunction', title: `${title(id)} between Earth and the Sun`, bodies: [id, 'sun'], text: `${title(id)} overtakes Earth on the inside track and moves from the evening sky to the morning sky. It usually passes above or below the Sun’s disc.` }))
    each(id, 180, () => ({ kind: 'conjunction', title: `${title(id)} behind the Sun`, bodies: [id, 'sun'], text: `${title(id)} is on the far side of the Sun, moving from the morning sky to the evening sky.` }))
    for (let e = SearchMaxElongation(NAME[id], at(from)); msOf(e.time) < to; e = SearchMaxElongation(NAME[id], at(msOf(e.time) + 5 * DAY))) {
      const ms = msOf(e.time)
      out.push({ id: `elongation-${id}-${Math.round(ms / DAY)}`, kind: 'elongation', ms, title: `${title(id)} farthest from the Sun`, bodies: [id, 'sun'], text: `${title(id)} stands ${fixed(e.elongation)}° from the Sun in the sky, its widest gap this time round. ${e.visibility === 'morning' ? 'Look low in the east before sunrise.' : 'Look low in the west after sunset.'}` })
    }
  }
  return out
}

const BRIGHT = ['mercury', 'venus', 'mars', 'jupiter', 'saturn']

/** Smallest arc of the ecliptic, in degrees, that holds all five naked-eye planets as seen from Earth. */
export function brightPlanetArc(ms: number): number {
  const lon = BRIGHT.map((id) => { const v = eqToEcl(geo(id, ms)); return wrapTau(Math.atan2(v[1], v[0])) / DEG }).sort((a, b) => a - b)
  let gap = lon[0] + 360 - lon[lon.length - 1]
  for (let i = 1; i < lon.length; i++) gap = Math.max(gap, lon[i] - lon[i - 1])
  return 360 - gap
}

function gatherings(from: number, to: number): SkyEvent[] {
  const out: SkyEvent[] = []
  const start = from - 2 * DAY, days = Math.ceil((to - from) / DAY) + 4
  const ids = [...BRIGHT, 'uranus', 'neptune']
  const track = new Map(ids.map((id) => [id, Array.from({ length: days }, (_, i) => geo(id, start + i * DAY))]))
  const keep = (ms: number) => ms >= from && ms < to
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (i >= 5) continue
      const a = track.get(ids[i])!, b = track.get(ids[j])!
      const apart = (ms: number) => angleBetween(geo(ids[i], ms), geo(ids[j], ms)) / DEG
      for (const day of dips(a.map((v, k) => angleBetween(v, b[k]) / DEG), start, DAY, j >= 5 ? 1 : 2.5)) {
        const ms = lowest(apart, day - DAY, day + DAY)
        const sep = apart(ms)
        if (!keep(ms) || sep > (j >= 5 ? 0.6 : 2)) continue
        const wide = sep < 1 ? `${fixed(sep * 60)} arcminutes` : `${fixed(sep, 1)}°`
        const compare = sep < 0.5 ? ', closer than the width of the Moon' : sep < 1 ? ', less than two Moon widths' : ''
        out.push({ id: `close-${ids[i]}-${ids[j]}-${Math.round(ms / DAY)}`, kind: 'close', ms, title: `${title(ids[i])} meets ${title(ids[j])}`, bodies: [ids[i], ids[j]], text: `The two planets appear ${wide} apart${compare}. ${where(ids[i], ms)}${j >= 5 ? ` ${title(ids[j])} needs binoculars or a telescope.` : ''}` })
      }
    }
  }
  const arc = Array.from({ length: days }, (_, i) => brightPlanetArc(start + i * DAY))
  for (const day of dips(arc, start, DAY, 75)) {
    const ms = lowest(brightPlanetArc, day - DAY, day + DAY, 600_000)
    const size = brightPlanetArc(ms), away = angleBetween(sun(ms), geo('jupiter', ms)) / DEG
    if (keep(ms)) out.push({ id: `alignment-${Math.round(ms / DAY)}`, kind: 'alignment', ms, title: 'Five planets gather', bodies: BRIGHT, text: `Mercury, Venus, Mars, Jupiter and Saturn all lie within ${fixed(size)}° of sky. ${away < 15 ? 'They are close to the Sun and hard to see.' : 'They never form a perfect line, because their orbits are tilted.'}` })
  }
  return out
}

function seasons(year: number): SkyEvent[] {
  const s = Seasons(year)
  const make = (t: AstroTime, name: string, text: string): SkyEvent => ({ id: `season-${Math.round(msOf(t) / DAY)}`, kind: 'season', ms: msOf(t), title: name, bodies: ['sun'], text })
  return [
    make(s.mar_equinox, 'March equinox', 'The Sun stands over the equator moving north. Day and night are almost equal everywhere.'),
    make(s.jun_solstice, 'June solstice', 'The north pole leans most toward the Sun. The north has its longest day and the south its shortest.'),
    make(s.sep_equinox, 'September equinox', 'The Sun stands over the equator moving south. Day and night are almost equal everywhere.'),
    make(s.dec_solstice, 'December solstice', 'The south pole leans most toward the Sun. The south has its longest day and the north its shortest.'),
  ]
}

/** Every event of one calendar year, in order. `year` is astronomical, so 0 is 1 BC. */
export function eventsOfYear(year: number): SkyEvent[] {
  const from = msFromCalendar(year, 1, 1), to = msFromCalendar(year + 1, 1, 1)
  return [...eclipses(from, to), ...transits(from, to), ...oppositions(from, to), ...gatherings(from, to), ...seasons(year)].filter((e) => e.ms >= from && e.ms < to).sort((a, b) => a.ms - b.ms)
}
