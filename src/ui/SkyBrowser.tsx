import { useEffect, useMemo, useState } from 'react'
import { CORE_BODIES } from '../data/bodies.ts'
import { localTime, sight, sightFixed, timeBasis } from '../data/describeSky.ts'
import { plain } from '../data/search.ts'
import { GALAXY_ID } from '../data/skydata.ts'
import { LY } from '../data/describeSky.ts'
import { type DeepSky, deepName, starName } from '../data/skydata.ts'
import { compass, nextDark, riseSet } from '../ephemeris/observe.ts'
import { type Place, useStore } from '../state/store.ts'
import { Group, type Item } from './Browser.tsx'
import { engine } from './engineRef.ts'
import { usePhotos, useSky } from './useCatalogue.ts'

/** Simulated time, refreshed at most once a second and only when it has moved enough to matter. */
export function useSlowMs(stepMs = 60_000): number {
  const [ms, set] = useState(() => useStore.getState().nowMs)
  useEffect(() => {
    const t = setInterval(() => { const now = useStore.getState().nowMs; set((old) => (Math.abs(now - old) >= stepMs ? now : old)) }, 500)
    return () => clearInterval(t)
  }, [stepMs])
  return ms
}

const TINT = { galaxy: '#cfcbe8', group: '#cfcbe8', nebula: '#e58a92', planetary: '#e58a92', remnant: '#e58a92', open: '#9cc7da', globular: '#9cc7da' }
/** Deep-sky objects in the three kinds people look for. */
const SORTS = [
  { title: 'Nebulae', of: (d: DeepSky) => d.kind === 'nebula' || d.kind === 'planetary' || d.kind === 'remnant' },
  { title: 'Galaxies', of: (d: DeepSky) => d.kind === 'galaxy' || d.kind === 'group' },
  { title: 'Star clusters', of: (d: DeepSky) => d.kind === 'open' || d.kind === 'globular' },
]
const isKnown = (d: DeepSky) => !!(d.name || d.messier)
/** The ones people have heard of, then all the others, each from bright to faint as the catalogue is. */
const knownFirst = (xs: DeepSky[]) => [...xs.filter(isKnown), ...xs.filter((d) => !isKnown(d))]
const PLANETS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
const at = (alt: number, az: number) => `${Math.round(alt)}° ${compass(az)}`

function SunTimes({ ms, place }: { ms: number; place: Place }) {
  const rows = useMemo(() => {
    if (place.body !== 'earth') return null
    const sun = riseSet('sun', ms, place), dark = nextDark(ms, place)
    const day = (t: number | null) => (t === null ? Infinity : t)
    const list: [string, number | null][] = [['Sunset', sun?.set ?? null], ['Dark from', dark], ['Sunrise', sun?.rise ?? null]]
    return list.filter((r) => r[1] !== null).sort((a, b) => day(a[1]) - day(b[1]))
  }, [Math.floor(ms / 600_000), place])
  return (
    <div className="sun-times">
      <p className="clock">{place.body === 'earth' ? localTime(ms, place) : place.name}<small>{timeBasis(place)}</small></p>
      {rows && <dl>{rows.map(([l, t]) => <div key={l}><dt>{l}</dt><dd>{localTime(t!, place)}</dd></div>)}{!rows.some((r) => r[0] === 'Dark from') && <div><dt>Never fully dark tonight</dt></div>}</dl>}
    </div>
  )
}

/** What can be seen now from the observer's place. */
export function SkyBrowser() {
  const ms = useSlowMs()
  const place = useStore((s) => s.place)
  const sky = useSky(), photos = usePhotos()
  const [filter, setFilter] = useState('')
  const [up, setUp] = useState(true)
  const w = engine()?.world
  const slow = Math.floor(ms / 300_000)
  const planets = useMemo((): (Item & { alt: number })[] => (!w ? [] : [...(place.body === 'earth' ? [] : ['earth']), ...PLANETS].filter((id) => id !== place.body).map((id) => {
    const b = CORE_BODIES.find((x) => x.id === id)!, s = sight(w, id, ms, place)!
    const next = s.alt < 0 && place.body === 'earth' ? riseSet(id, ms, place) : null
    return { id, name: b.name, color: b.look.color, alt: s.alt, size: s.alt >= 0 ? at(s.alt, s.az) : next?.rise ? `rises ${localTime(next.rise, place)}` : 'not up' }
  })), [slow, place, w])
  const rest = useMemo(() => {
    if (!sky || !w) return null
    const list = <T extends { ra: number; dec: number }>(xs: T[], make: (x: T) => Omit<Item, 'size'>) => xs.map((x) => { const s = sightFixed(w, x, ms, place)!; return { ...make(x), alt: s.alt, size: s.alt >= 0 ? at(s.alt, s.az) : 'not up' } })
    return {
      cons: list(sky.constellations.map((c) => ({ ...c, ra: c.at[0], dec: c.at[1] })).sort((a, b) => a.name.localeCompare(b.name)), (c) => ({ id: `con:${c.id}`, name: c.name, color: '#5f8798' })),
      stars: list(sky.stars.filter((s) => s.name).slice(0, 120), (s) => ({ id: s.id, name: starName(s, sky.con), color: s.bv > 1.1 ? '#ffb27a' : s.bv > 0.45 ? '#ffe6b8' : '#cfe0ff' })),
      deep: SORTS.map(({ title, of }) => ({ title, items: list(knownFirst(sky.deep.filter(of)), (d) => ({ id: d.id, name: d.name && d.messier ? `${d.name}, M${d.messier}` : deepName(d), color: TINT[d.kind], cell: photos?.[d.code]?.cell })) })),
    }
  }, [sky, photos, w, slow, place])
  const q = plain(filter.trim())
  const keep = (xs: (Item & { alt: number })[]) => xs.filter((x) => (q ? plain(x.name).includes(q) : !up || x.alt > 0))
  const groups = [{ title: 'Sun, Moon and planets', items: q ? keep(planets) : planets, open: true }, ...(rest ? [...rest.deep.map((g, i) => ({ title: g.title, items: keep(g.items), open: i < 2 })), { title: 'Bright stars', items: keep(rest.stars) }, { title: 'Constellations', items: keep(rest.cons) }] : [])]
  return (
    <div className="browser">
      <SunTimes ms={ms} place={place} />
      <div className="browser-tools sky-tools">
        <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name" aria-label="Filter the sky by name" />
        <label className="check"><input type="checkbox" checked={up} onChange={(e) => setUp(e.target.checked)} />Only what is up</label>
      </div>
      <nav className="scroll" aria-label="Sky">
        {groups.map((g) => (!q || g.items.length > 0) && <Group key={g.title + !!q} title={g.title} items={g.items} open={g.open || !!q} empty="None of these are up now." />)}
        {q && !groups.some((g) => g.items.length) && <p className="note p-4">Nothing here is called “{filter}”.</p>}
      </nav>
    </div>
  )
}

/** Destinations beyond the Solar System, nearest first. */
export function DeepBrowser() {
  const sky = useSky(), photos = usePhotos()
  const [filter, setFilter] = useState('')
  const groups = useMemo(() => {
    if (!sky) return []
    const ly = (pc: number) => (pc * LY >= 1e6 ? `${(pc * LY / 1e6).toFixed(1)} million ly` : `${Number((pc * LY).toPrecision(3)).toLocaleString('en')} ly`)
    const byDistance = <T extends { distPc: number | null }>(xs: T[]) => xs.filter((x) => x.distPc).sort((a, b) => a.distPc! - b.distPc!)
    const deep = (xs: typeof sky.deep) => byDistance(xs).map((d): Item => ({ id: d.id, name: deepName(d), size: ly(d.distPc!), color: TINT[d.kind], cell: photos?.[d.code]?.cell }))
    const near = byDistance(sky.stars.filter((s) => s.name)).slice(0, 25), bright = byDistance(sky.stars.filter((s) => s.name && s.mag < 2 && !near.includes(s)))
    const star = (s: (typeof sky.stars)[number]): Item => ({ id: s.id, name: starName(s, sky.con), size: s.distPc! * LY < 100 ? `${(s.distPc! * LY).toFixed(1)} ly` : ly(s.distPc!), color: s.bv > 1.1 ? '#ffb27a' : s.bv > 0.45 ? '#ffe6b8' : '#cfe0ff' })
    const [nebulae, galaxies, clusters] = SORTS.map(({ of }) => sky.deep.filter(of))
    return [
      { title: 'The Milky Way and its neighbours', open: true, items: [{ id: GALAXY_ID, name: 'Milky Way', size: '', color: '#ffe6b8' }, ...deep(galaxies.filter((d) => isKnown(d) && d.distPc! < 2e6))] },
      { title: 'Nebulae', open: true, items: deep(nebulae) },
      { title: 'Famous galaxies', open: true, items: deep(galaxies.filter((d) => isKnown(d) && d.distPc! >= 2e6)) },
      { title: 'All galaxies', items: deep(galaxies) },
      { title: 'Star clusters', items: deep(clusters) },
      { title: 'Nearest named stars', items: near.map(star) }, { title: 'Bright stars', items: bright.map(star) },
    ]
  }, [sky, photos])
  const q = plain(filter.trim())
  return (
    <div className="browser">
      <div className="browser-tools" style={{ gridTemplateColumns: '1fr' }}><input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name" aria-label="Filter destinations by name" /></div>
      <nav className="scroll" aria-label="Destinations">
        {groups.map((g) => { const items = q ? g.items.filter((i) => plain(i.name).includes(q)) : g.items; return (!q || items.length > 0) && <Group key={g.title + !!q} title={g.title} items={items} open={g.open || !!q} /> })}
        {q && !groups.some((g) => g.items.some((i) => plain(i.name).includes(q))) && <p className="note p-4">Nothing here is called “{filter}”.</p>}
      </nav>
    </div>
  )
}
