import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CirclePlay, Eye } from 'lucide-react'
import { bestView } from '../data/describeSky.ts'
import type { EventKind, SkyEvent } from '../ephemeris/events.ts'
import { useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { MONTHS, dateParts, dateText, timeText, yearLabel } from './format.ts'
import { CloseButton, IconButton, PHONE } from './parts.tsx'
import { useEvents } from './useEvents.ts'

const GROUPS: { id: string; name: string; kinds: EventKind[] }[] = [
  { id: 'all', name: 'Everything', kinds: [] },
  { id: 'eclipse', name: 'Eclipses and transits', kinds: ['solar-eclipse', 'lunar-eclipse', 'transit'] },
  { id: 'near', name: 'Planets meeting', kinds: ['close', 'alignment'] },
  { id: 'best', name: 'Best time to see planets', kinds: ['opposition', 'elongation'] },
  { id: 'sun', name: 'Passing the Sun', kinds: ['conjunction'] },
  { id: 'season', name: 'Equinoxes and solstices', kinds: ['season'] },
]
const FIRST = -2999, LAST = 4999

/** Rare ones first class: these keep a brighter title in the list. */
const MAJOR = (e: SkyEvent) => /Total|Annular/.test(e.title) || e.kind === 'transit' || e.kind === 'alignment'

export function EventsPanel() {
  const now = dateParts(useStore((s) => s.nowMs)).year
  const active = useStore((s) => s.event)
  const [year, setYear] = useState(now)
  const [typed, setTyped] = useState<string | null>(null)
  const [group, setGroup] = useState('all')
  const events = useEvents(year)
  const kinds = GROUPS.find((g) => g.id === group)!.kinds
  const list = events?.filter((e) => !kinds.length || kinds.includes(e.kind))
  // Opens at the next event rather than in January.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!list?.length || !box.current || year !== now) return
    const next = list.findIndex((e) => e.ms >= useStore.getState().nowMs)
    const li = box.current.querySelectorAll('li')[next < 0 ? list.length - 1 : next]
    box.current.scrollTop += li.getBoundingClientRect().top - box.current.getBoundingClientRect().top - 36
  }, [events, group])
  const go = (y: number) => { setYear(Math.min(LAST, Math.max(FIRST, y))); setTyped(null) }
  const show = (e: SkyEvent) => { engine()?.showEvent(e); if (matchMedia(PHONE).matches) useStore.setState({ leftOpen: false }) }
  return (
    <div className="events">
      <div className="year">
        <IconButton icon={ChevronLeft} label="Year before" disabled={year <= FIRST} onClick={() => go(year - 1)} />
        <input aria-label="Year. Use a minus sign for BC" inputMode="numeric" value={typed ?? yearLabel(year)} onFocus={() => setTyped(year > 0 ? String(year) : `-${1 - year}`)} onBlur={() => setTyped(null)} onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => { if (e.key !== 'Enter') return; const y = Math.trunc(Number((typed ?? '').replace('−', '-'))); if (y) go(y < 0 ? y + 1 : y); e.currentTarget.blur() }} />
        <IconButton icon={ChevronRight} label="Year after" disabled={year >= LAST} onClick={() => go(year + 1)} />
      </div>
      <select aria-label="Kind of event" value={group} onChange={(e) => setGroup(e.target.value)}>{GROUPS.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <div className="scroll" ref={box} key={`${year}${group}`}>
        {!list ? <p className="note p-4" role="status">Working out {yearLabel(year)}</p> : list.length === 0 ? <p className="note p-4">None in {yearLabel(year)}. Try another year.</p> : (
          <ol className="event-list">
            {list.map((e, i) => {
              const d = dateParts(e.ms), first = i === 0 || dateParts(list[i - 1].ms).month !== d.month
              return (
                <li key={e.id}>
                  {first && <h3>{MONTHS[d.month]}</h3>}
                  <button type="button" aria-current={active?.id === e.id} data-major={MAJOR(e)} onClick={() => show(e)}><time dateTime={new Date(e.ms).toISOString()}>{d.day}</time><span>{e.title}</span></button>
                </li>
              )
            })}
          </ol>
        )}
      </div>
      {(year < 1600 || year > 2200) && <p className="note border-t border-line p-3">So far from today, Earth’s uneven spin makes eclipse times and places uncertain.</p>}
    </div>
  )
}

/** Watches an event from the ground: an eclipse where it is greatest, anything else from the user's place in a dark sky. */
function fromEarth(event: SkyEvent) {
  const e = engine()
  if (!e) return
  const { homePlace } = useStore.getState()
  if (event.kind === 'solar-eclipse' && event.lat !== undefined && event.lon !== undefined) {
    useStore.setState({ place: { body: 'earth', lat: Math.round(event.lat * 100) / 100, lon: Math.round(event.lon * 100) / 100, name: 'Where it is greatest' } })
    void e.travel('sky', 'sun').then(() => e.planetarium?.look('sun', true))
    return
  }
  if (homePlace.body !== 'earth') useStore.setState({ place: { body: 'earth', lat: 51.48, lon: 0, name: 'Greenwich', zone: 'Europe/London' } })
  const place = useStore.getState().place
  const targets = event.kind === 'transit' ? ['sun'] : event.bodies.filter((b) => b !== 'sun' && b !== 'earth')
  const t = event.kind === 'transit' || event.kind === 'lunar-eclipse' ? null : bestView(e.world, targets, event.ms, place)
  if (t !== null) e.clock.glide(t, 1.5)
  void e.travel('sky', targets[0]).then(() => { if (targets.length === 1) e.planetarium?.look(targets[0], true) })
}

/** Explains the event on show, and replays it. */
export function EventCard() {
  const event = useStore((s) => s.event)
  if (!event) return null
  return (
    <section className="card" aria-label={event.title}>
      <header><h2>{event.title}</h2><CloseButton onClick={() => useStore.setState({ event: null })} /></header>
      <p className="when">{dateText(event.ms)}, {timeText(event.ms)} UTC</p>
      <p>{event.text}</p>
      <div className="actions">
        <button type="button" className="button" onClick={() => engine()?.playEvent(event)}><CirclePlay size={16} strokeWidth={1.6} aria-hidden />Watch it happen</button>
        <button type="button" className="button" onClick={() => engine()?.showEvent(event)}>Show the peak</button>
        {event.kind !== 'season' && event.kind !== 'conjunction' && <button type="button" className="button" onClick={() => fromEarth(event)}><Eye size={16} strokeWidth={1.6} aria-hidden />See it from Earth</button>}
      </div>
    </section>
  )
}
