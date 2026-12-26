import { useMemo, useState } from 'react'
import { LocateFixed, MapPin } from 'lucide-react'
import { CORE_BODIES } from '../data/bodies.ts'
import { CITIES } from '../data/cities.ts'
import { GROUNDS } from '../data/grounds.ts'
import { plain } from '../data/search.ts'
import { type Place, usePick, useStore } from '../state/store.ts'
import { compass } from '../ephemeris/observe.ts'
import { engine } from './engineRef.ts'
import { degrees } from './format.ts'
import { Popover } from './parts.tsx'
import { useSky } from './useCatalogue.ts'

export const choosePlace = (place: Place) => useStore.setState({ place, homePlace: place })
const nameOf = (id: string) => CORE_BODIES.find((b) => b.id === id)!.name
export const coordinates = (lat: number, lon: number) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`

function PlaceForm({ close }: { close: () => void }) {
  const { place, homePlace } = usePick('place', 'homePlace')
  const [q, setQ] = useState('')
  const [lat, setLat] = useState(String(place.lat)), [lon, setLon] = useState(String(place.lon))
  const [state, setState] = useState<'idle' | 'asking' | string>('idle')
  const found = useMemo(() => { const k = plain(q.trim()); return k ? CITIES.filter((c) => plain(`${c.name} ${c.country}`).includes(k)).sort((a, b) => Number(plain(b.name).startsWith(k)) - Number(plain(a.name).startsWith(k))).slice(0, 7) : [] }, [q])
  const y = Number(lat), x = Number(lon)
  const valid = lat.trim() !== '' && lon.trim() !== '' && Math.abs(y) <= 90 && Math.abs(x) <= 180
  const pick = (c: (typeof CITIES)[number]) => { choosePlace({ body: 'earth', lat: c.lat, lon: c.lon, name: c.name, zone: c.zone }); close() }
  const locate = () => {
    if (!navigator.geolocation) { setState('This browser cannot find your location. Type a city or coordinates instead.'); return }
    setState('asking')
    navigator.geolocation.getCurrentPosition(
      (p) => { choosePlace({ body: 'earth', lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100, name: 'Your location', zone: Intl.DateTimeFormat().resolvedOptions().timeZone }); close() },
      (e) => setState(e.code === e.PERMISSION_DENIED ? 'Location access is blocked for this page. Allow it in the browser, or type a city.' : 'Your location could not be found. Type a city or coordinates instead.'),
      { timeout: 15_000, maximumAge: 600_000 },
    )
  }
  return (
    <div className="place">
      {homePlace !== place && <button type="button" className="button" onClick={() => { useStore.setState({ place: homePlace }); close() }}>Back to {homePlace.name}</button>}
      <div className="picker">
        <input type="search" value={q} placeholder="City" aria-label="Find a city" autoComplete="off" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); pick(found[0]) } }} />
        {q.trim() && <div className="cities">{found.length ? found.map((c) => <button key={c.name} type="button" onClick={() => pick(c)}>{c.name}<small>{c.country}</small></button>) : <p className="note p-2">Not in the list. Enter its coordinates below.</p>}</div>}
      </div>
      <button type="button" className="button" disabled={state === 'asking'} onClick={locate}><LocateFixed size={16} strokeWidth={1.6} aria-hidden />{state === 'asking' ? 'Waiting for the browser' : 'Use my location'}</button>
      {state !== 'idle' && state !== 'asking' && <p className="error" role="alert">{state}</p>}
      <form onSubmit={(e) => { e.preventDefault(); if (!valid) return; const same = CITIES.find((c) => c.lat === y && c.lon === x && place.body === 'earth'); choosePlace({ body: place.body, lat: y, lon: x, name: same?.name ?? coordinates(y, x), zone: same?.zone }); close() }}>
        <label className="field">Latitude<input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} aria-invalid={!valid} /></label>
        <label className="field">Longitude<input inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} aria-invalid={!valid} /></label>
        <button type="submit" className="button" disabled={!valid}>Go</button>
      </form>
      {!valid && <p className="error">Latitude runs from −90 to 90 and longitude from −180 to 180. South and west are negative.</p>}
      <label className="field">Stand on
        <select value={place.body} onChange={(e) => { const body = e.target.value; choosePlace(body === 'earth' ? { body, lat: CITIES[0].lat, lon: CITIES[0].lon, name: CITIES[0].name, zone: CITIES[0].zone } : { body, lat: 10, lon: body === 'moon' ? 20 : 0, name: body === 'moon' ? 'The Moon' : nameOf(body) }); close() }}>
          {GROUNDS.map((g) => <option key={g} value={g}>{nameOf(g)}</option>)}
        </select>
      </label>
    </div>
  )
}

/** The observer's place, where the Solar System view shows its scale. */
export function PlaceButton() {
  const place = useStore((s) => s.place)
  return (
    <Popover label="Where you stand" align="end" className="w-80" button={(p) => <button type="button" className="scale-button" {...p} title="Change where you stand"><MapPin size={16} strokeWidth={1.6} aria-hidden /><span className="truncate">{place.name}</span></button>}>
      {(close) => <PlaceForm close={close} />}
    </Popover>
  )
}

const SIDES: [string, number][] = [['North', 0], ['East', 90], ['South', 180], ['West', 270]]
const SHORT = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

/** A compass card that turns under a fixed mark, as on a ship. */
export function Compass() {
  const aim = useStore((s) => s.aim)
  const sky = useSky()
  if (!aim) return null
  const face = (az: number, alt = 24) => { const p = engine()?.planetarium; p?.face(az, alt, Math.max(60, p.aimed.fov)) }
  return (
    <Popover label="Direction of view" align="end" className="w-64" button={(p) => (
      <button type="button" className="compass" {...p} aria-label={`Facing ${compass(aim.az)}. Change direction`} title="Change direction">
        <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden>
          <g transform={`rotate(${-aim.az} 22 22)`} stroke="currentColor" strokeWidth="1.2">
            {Array.from({ length: 24 }, (_, i) => <path key={i} d={`M22 3.500v${i % 6 ? 3 : 5.500}`} transform={`rotate(${i * 15} 22 22)`} opacity={i % 6 ? 0.45 : 1} stroke={i ? 'currentColor' : 'var(--color-alarm)'} />)}
          </g>
          <path d="M22 0l3 4h-6z" fill="var(--color-sodium)" />
          <text x="22" y="26.500" textAnchor="middle" fill="currentColor" fontSize="12.500" fontWeight="520">{SHORT[Math.round(aim.az / 45) % 8]}</text>
        </svg>
      </button>
    )}>
      {() => (
        <div className="facing">
          <p>{aim.alt > 80 ? 'Straight up' : `Facing ${compass(aim.az)}, ${degrees(aim.alt, 0)} up`}<small>The middle of the view is in {sky?.con.get(aim.con)?.name ?? aim.con}</small></p>
          <div>{SIDES.map(([n, az]) => <button key={n} type="button" className="button" onClick={() => face(az)}>{n}</button>)}<button type="button" className="button wide" onClick={() => face(aim.az, 88)}>Straight up</button></div>
        </div>
      )}
    </Popover>
  )
}
