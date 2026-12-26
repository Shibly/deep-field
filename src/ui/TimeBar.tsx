import { useEffect, useRef, useState } from 'react'
import { ChevronsLeft, ChevronsRight, Pause, Play, Rewind } from 'lucide-react'
import { RATES } from '../engine/clock.ts'
import { CLOCK_MAX, CLOCK_MIN, MOONS_TESTED, PLANETS_TESTED, msFromCalendar } from '../ephemeris/time.ts'
import { usePick, useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { MONTHS, dateParts, dateText, timeText } from './format.ts'
import { IconButton, PHONE, Popover } from './parts.tsx'
import { Ruler } from './ruler.ts'
import { loadEvents } from './useEvents.ts'

const setRate = (rate: number) => useStore.setState({ rate, playing: true })
/** Steps through the named rates without passing through zero, so direction is always a separate choice. */
function step(dir: 1 | -1) {
  const { rate } = useStore.getState()
  const sign = Math.sign(rate) || 1, abs = Math.abs(rate)
  const next = dir > 0 ? RATES.find((r) => r.rate > abs * 1.001) : [...RATES].reverse().find((r) => r.rate < abs * 0.999)
  if (next) setRate(sign * next.rate)
}

const STEPS = [['year', 31_556_952], ['month', 2_629_746], ['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60], ['second', 1]] as const

export function rateText(rate: number) {
  const abs = Math.abs(rate), known = RATES.find((r) => r.rate === abs)
  // The largest unit that divides evenly, or failing that the largest that fits.
  const [unit, size] = STEPS.find(([, s]) => abs >= s && Number.isInteger(abs / s)) ?? STEPS.find(([, s]) => abs >= s) ?? STEPS[6]
  const n = new Intl.NumberFormat('en', { maximumSignificantDigits: 3 }).format(abs / size)
  const label = known ? known.label : `${n} ${unit}${n === '1' ? '' : 's'} per second`
  return rate < 0 ? (label === 'Real time' ? 'Real time, reversed' : `${label}, reversed`) : label
}

const UNITS = [['seconds', 1], ['minutes', 60], ['hours', 3600], ['days', 86_400], ['years', 31_556_952]] as const

function RateMenu({ close }: { close: () => void }) {
  const rate = useStore((s) => s.rate)
  const sign = Math.sign(rate) || 1
  const [amount, setAmount] = useState('30')
  const [unit, setUnit] = useState(3)
  const value = Number(amount)
  const valid = value > 0 && value * UNITS[unit][1] <= 3_155_695_200
  return (
    <div className="grid gap-3">
      <ul className="menu">
        {RATES.map((r) => (
          <li key={r.rate}><button type="button" aria-current={Math.abs(rate) === r.rate} onClick={() => { setRate(sign * r.rate); close() }}>{r.label}</button></li>
        ))}
      </ul>
      <form className="grid gap-2 border-t border-line pt-3" onSubmit={(e) => { e.preventDefault(); if (valid) { setRate(sign * value * UNITS[unit][1]); close() } }}>
        <div className="flex items-end gap-2">
          <label className="field w-20">Each second<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!valid} /></label>
          <select aria-label="Unit of time" value={unit} onChange={(e) => setUnit(+e.target.value)} className="flex-1">{UNITS.map(([u], i) => <option key={u} value={i}>{u}</option>)}</select>
          <button type="submit" className="button" disabled={!valid}>Set speed</button>
        </div>
        {!valid && <p className="error">Enter a number above zero, up to 100 years.</p>}
      </form>
    </div>
  )
}

const JUMPS: [label: string, ms: number][] = [
  ['Galileo sees Jupiter’s moons, 7 January 1610', msFromCalendar(1610, 1, 7, 18)], ['Apollo 11 lands, 20 July 1969', msFromCalendar(1969, 7, 20, 20, 17)], ['Voyager 2 at Neptune, 25 August 1989', msFromCalendar(1989, 8, 25, 3, 56)],
  ['Comet Halley near the Sun, 9 February 1986', msFromCalendar(1986, 2, 9, 11)], ['Venus crosses the Sun, 6 June 2012', msFromCalendar(2012, 6, 6, 1, 30)], ['New Horizons at Pluto, 14 July 2015', msFromCalendar(2015, 7, 14, 11, 50)],
  ['Apophis passes Earth, 13 April 2029', msFromCalendar(2029, 4, 13, 21, 46)], ['Comet Halley returns, 28 July 2061', msFromCalendar(2061, 7, 28)],
]

function DateForm({ close }: { close: () => void }) {
  const [p] = useState(() => dateParts(useStore.getState().nowMs))
  const [day, setDay] = useState(String(p.day)), [month, setMonth] = useState(p.month)
  const [year, setYear] = useState(String(p.year > 0 ? p.year : 1 - p.year)), [bc, setBc] = useState(p.year <= 0)
  const [time, setTime] = useState(timeText(useStore.getState().nowMs))
  const y = bc ? 1 - Number(year) : Number(year)
  const [h, m] = time.split(':').map(Number)
  const clock = /^([01]?\d|2[0-3]):[0-5]\d$/.test(time.trim())
  const ms = msFromCalendar(y, month + 1, Number(day), h || 0, m || 0)
  const real = Number.isInteger(Number(day)) && Number.isInteger(Number(year)) && Number(year) > 0 && new Date(ms).getUTCMonth() === month && Number(day) > 0
  const problem = !clock ? 'Write the time as hours and minutes, such as 18:30.' : !real ? 'That day does not exist. Check the day and month.' : ms < CLOCK_MIN || ms > CLOCK_MAX ? 'Choose a year from 3000 BC to AD 4999.' : null
  const go = (t: number) => { engine()?.clock.glide(t); close() }
  return (
    <div className="grid gap-4">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!problem) go(ms) }}>
        <div className="flex gap-2">
          <label className="field w-14">Day<input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="field flex-1">Month<select value={month} onChange={(e) => setMonth(+e.target.value)}>{MONTHS.map((x, i) => <option key={x} value={i}>{x}</option>)}</select></label>
          <label className="field w-16">Year<input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} /></label>
          <label className="field w-16">Era<select value={bc ? 'bc' : 'ad'} onChange={(e) => setBc(e.target.value === 'bc')}><option value="ad">AD</option><option value="bc">BC</option></select></label>
        </div>
        <div className="flex items-end gap-2">
          <label className="field w-28">Time (UTC)<input inputMode="numeric" value={time} onChange={(e) => setTime(e.target.value)} /></label>
          <button type="submit" className="button flex-1" disabled={!!problem}>Go to date</button>
          <button type="button" className="button" onClick={() => { useStore.setState({ rate: 1, playing: true }); go(Date.now()) }}>Now</button>
        </div>
        {problem ? <p className="error" role="alert">{problem}</p> : ms < Date.UTC(1582, 9, 15) && <p className="note">Dates use today’s Gregorian calendar throughout, so they differ from historical records before 1582.</p>}
      </form>
      <ul className="menu border-t border-line pt-2">
        {JUMPS.map(([label, t]) => <li key={label}><button type="button" onClick={() => go(t)}>{label}</button></li>)}
      </ul>
    </div>
  )
}

/** The time ruler: a graduated scale that slides under a fixed mark and can be dragged like a vernier. */
function TimeRuler() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const r = new Ruler(ref.current!, () => engine())
    return () => r.dispose()
  }, [])
  const now = useStore((s) => s.nowMs)
  const nudge = (d: number) => { const e = engine(); if (e) e.clock.set(e.clock.ms + d) }
  return (
    <canvas
      ref={ref} className="ruler" tabIndex={0} role="slider" aria-label="Simulation date" aria-valuemin={-3000} aria-valuemax={5000} aria-valuenow={dateParts(now).year} aria-valuetext={`${dateText(now)}, ${timeText(now)} UTC`}
      onKeyDown={(e) => {
        const big = e.shiftKey ? 30 : 1
        const d = { ArrowLeft: -86_400_000 * big, ArrowRight: 86_400_000 * big, PageDown: -365.25 * 86_400_000, PageUp: 365.25 * 86_400_000 }[e.key]
        if (d) { e.preventDefault(); nudge(d) }
      }}
    />
  )
}

export function TimeBar() {
  const { playing, rate, nowMs, tour } = usePick('playing', 'rate', 'nowMs', 'tour')
  const year = dateParts(nowMs).year
  // Marks on the ruler for this year and the next, unless years are flying past.
  useEffect(() => { if (Math.abs(rate) > 2_700_000) return; const t = setTimeout(() => { void loadEvents(year); if (year < 4999) void loadEvents(year + 1) }, 700); return () => clearTimeout(t) }, [year, rate])
  const fast = Math.abs(rate) >= 604_800 && playing
  const outside = nowMs < PLANETS_TESTED[0] || nowMs > PLANETS_TESTED[1]
  const oldMoons = nowMs < MOONS_TESTED[0] || nowMs > MOONS_TESTED[1]
  const note = tour && matchMedia(PHONE).matches ? null : outside ? 'Beyond the years checked against JPL, positions are extrapolated' : fast ? 'Quick spins and moons are held still at this speed' : oldMoons ? 'Moon positions are approximate before 1950 and after 2050' : null
  return (
    <section className="timebar" aria-label="Time">
      <TimeRuler />
      <div className="time-controls">
        <div className="flex items-center">
          <IconButton icon={Rewind} label={rate < 0 ? 'Run time forward' : 'Run time backward'} active={rate < 0} onClick={() => setRate(-rate)} />
          <IconButton icon={ChevronsLeft} label="Slower" onClick={() => step(-1)} disabled={Math.abs(rate) <= 1} />
          <button type="button" className="play" aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={() => useStore.setState({ playing: !playing })}>
            {playing ? <Pause size={20} strokeWidth={1.6} aria-hidden /> : <Play size={20} strokeWidth={1.6} aria-hidden />}
          </button>
          <IconButton icon={ChevronsRight} label="Faster" onClick={() => step(1)} disabled={Math.abs(rate) >= RATES[RATES.length - 1].rate} />
        </div>
        <Popover label="Choose a date" className="w-88" button={(p) => (
          <button type="button" className="date" {...p} title="Choose a date">
            <time dateTime={new Date(nowMs).toISOString()}>{dateText(nowMs)}</time>
            <span>{timeText(nowMs, Math.abs(rate) < 60)} UTC</span>
          </button>
        )}>{(close) => <DateForm close={close} />}</Popover>
        <Popover label="Speed of time" className="w-80" button={(p) => <button type="button" className="rate" {...p} title="Choose a speed">{playing ? rateText(rate) : 'Paused'}</button>}>{(close) => <RateMenu close={close} />}</Popover>
      </div>
      {note && <p className="time-note" role="status">{note}</p>}
    </section>
  )
}
