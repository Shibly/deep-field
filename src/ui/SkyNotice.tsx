import { useMemo, useState } from 'react'
import { localTime, sight, sightFixed } from '../data/describeSky.ts'
import { deepName, starName } from '../data/skydata.ts'
import { nextDark, riseSet } from '../ephemeris/observe.ts'
import { usePick } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { CloseButton } from './parts.tsx'
import { useSlowMs } from './SkyBrowser.tsx'
import { useSky } from './useCatalogue.ts'

/** Explains why something cannot be seen from here now, and offers the ways around it. */
export function SkyNotice() {
  const { mode, selected, settings, place, notice, set, setSetting, travelling } = usePick('mode', 'selected', 'settings', 'place', 'notice', 'set', 'setSetting', 'travelling')
  const ms = useSlowMs(30_000)
  const sky = useSky()
  const [closed, setClosed] = useState('')
  const e = engine()
  const earth = place.body === 'earth'
  const about = useMemo(() => {
    if (!e || mode !== 'sky') return null
    const w = e.world
    const fixed = selected && (sky?.star.get(selected) ?? sky?.deepById.get(selected) ?? (selected.startsWith('con:') ? (() => { const c = sky?.con.get(selected.slice(4)); return c && { ra: c.at[0], dec: c.at[1] } })() : undefined))
    const s = !selected ? null : fixed ? sightFixed(w, fixed, ms, place) : selected.includes(':') ? null : sight(w, selected.split('/')[0], ms, place)
    const name = !selected ? '' : selected.startsWith('con:') ? sky?.con.get(selected.slice(4))?.name : sky?.star.has(selected) ? starName(sky.star.get(selected)!, sky.con) : sky?.deepById.has(selected) ? deepName(sky.deepById.get(selected)!) : `${selected === 'sun' || selected === 'moon' ? 'The ' : ''}${w.states.get(selected.split('/')[0])?.body.name}`
    const low = s !== null && s.alt < -0.5
    const target = fixed ? { ra: fixed.ra, dec: fixed.dec } : selected
    return { low, name, times: low && earth && target ? riseSet(target as string, ms, place) : null, sun: sight(w, 'sun', ms, place)?.alt ?? -90 }
  }, [e, mode, selected, sky, ms, place])
  if (notice) return <section className="card" role="alert"><header><h2>Something went wrong</h2><CloseButton onClick={() => set({ notice: null })} /></header><p>{notice}</p></section>
  if (!about || travelling) return null
  const glide = (t: number) => { set({ playing: false }); e?.clock.glide(t, 1.8) }
  if (about.low && settings.ground && closed !== selected) {
    const t = about.times, rises = !!t?.high && t.highAlt > 0.5
    return (
      <section className="card" aria-label="Below the horizon">
        <header><h2>{about.name} is below the horizon</h2><CloseButton onClick={() => setClosed(selected!)} /></header>
        <p>{!earth ? 'It is on the other side of this world.' : rises ? t!.rise ? `It rises at ${localTime(t!.rise, place)} and stands highest at ${localTime(t!.high!, place)}.` : `It stands highest at ${localTime(t!.high!, place)}.` : `It never rises as seen from ${place.name}.`}</p>
        <div className="actions">
          {rises && <button type="button" className="button" onClick={() => glide(t!.high!)}>Go to when it is highest</button>}
          <button type="button" className="button" onClick={() => setSetting('ground', false)}>Hide the ground</button>
        </div>
      </section>
    )
  }
  if (about.sun > -5 && settings.daylight && (earth || place.body === 'mars') && selected !== 'sun' && closed !== 'day') {
    const dark = earth ? nextDark(ms, place) ?? nextDark(ms, place, 8) : null
    return (
      <section className="card" aria-label="Daylight">
        <header><h2>{about.sun > -0.8 ? 'The Sun is up' : 'It is still twilight'}</h2><CloseButton onClick={() => setClosed('day')} /></header>
        <p>{dark ? `The sky is dark from ${localTime(dark, place)}.` : 'Daylight hides the stars.'}</p>
        <div className="actions">
          {dark && <button type="button" className="button" onClick={() => glide(dark + 600_000)}>Go to nightfall</button>}
          <button type="button" className="button" onClick={() => setSetting('daylight', false)}>Hide daylight</button>
        </div>
      </section>
    )
  }
  return null
}
