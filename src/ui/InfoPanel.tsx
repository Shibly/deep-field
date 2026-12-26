import { type ReactNode, useDeferredValue, useMemo, useState } from 'react'
import { Eye, Flame, Layers2, LocateFixed, Orbit, Rocket, Ruler, Scale, Tornado } from 'lucide-react'
import { CORE_BODIES } from '../data/bodies.ts'
import { type Group, type Line, describe } from '../data/describe.ts'
import { typeOf } from '../data/derive.ts'
import { FACTS, type Facts } from '../data/facts.ts'
import { FEATURES, featuresOf } from '../data/features.ts'
import images from '../data/generated/images.json' with { type: 'json' }
import textures from '../data/generated/textures.json' with { type: 'json' }
import { GROUNDS } from '../data/grounds.ts'
import { MISSIONS, type Mission, missionsTo } from '../data/missions.ts'
import { plain } from '../data/search.ts'
import type { Body } from '../data/types.ts'
import { type Lenses, usePick, useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { celsius, isoMs, isoText, num } from './format.ts'
import { CloseButton, Modal, Section } from './parts.tsx'
import { SkyPanel, Views, useBodySky } from './SkyPanels.tsx'
import { useCatalogue } from './useCatalogue.ts'

const IMAGES = images as Record<string, { id: string; title: string; credit: string; w: number; h: number }[]>
const MAPS = textures as Record<string, { unmapped?: number; mono?: boolean }>
const src = (id: string) => `${import.meta.env.BASE_URL}images/${id}.webp`
const go = (id: string) => engine()?.goTo(id)
const TAG = { measured: '', estimated: 'estimated', modelled: 'from a model' }

export function Lines({ lines }: { lines: Line[] }) {
  return (
    <dl className="lines">
      {lines.map((l) => (
        <div key={l.label} title={l.source && `Source: ${l.source}`} data-long={l.value.length > 34 || undefined}>
          <dt>{l.label}{l.help && <small>{l.help}</small>}</dt>
          <dd>{l.value}{l.basis && l.basis !== 'measured' && <small>{TAG[l.basis]}</small>}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Gallery({ id }: { id: string }) {
  const list = IMAGES[id] ?? []
  const [open, setOpen] = useState<number | null>(null)
  if (!list.length) return null
  const big = open === null ? null : list[open]
  return (
    <>
      <div className="gallery" data-count={list.length}>
        {list.map((x, i) => (
          <button key={x.id} type="button" onClick={() => setOpen(i)} aria-label={`Enlarge: ${x.title}`}><img src={src(x.id)} alt={x.title} width={x.w} height={x.h} loading="lazy" /></button>
        ))}
      </div>
      {big && (
        <Modal label={big.title} onClose={() => setOpen(null)} className="photo">
          <img src={src(big.id)} alt={big.title} width={big.w} height={big.h} />
          <footer><div><b>{big.title}</b><small>{big.credit}</small></div><CloseButton onClick={() => setOpen(null)} /></footer>
        </Modal>
      )}
    </>
  )
}

function Air({ a }: { a: NonNullable<Facts['atmosphere']> }) {
  const shades = ['#9cc7da', '#6d94a8', '#c9b48e', '#8a7f6d', '#5b6670']
  return (
    <div className="air">
      <div className="air-bar" aria-hidden>{a.gases.map(([g, p], i) => <i key={g} style={{ flexGrow: Math.max(p, 0.6), background: shades[i % 5] }} />)}</div>
      <ul>{a.gases.map(([g, p], i) => <li key={g}><i style={{ background: shades[i % 5] }} aria-hidden />{g}<b>{num(p, 4)}%</b></li>)}</ul>
      {a.pressurePa !== undefined && <p className="note">Surface pressure {a.pressurePa >= 1000 ? a.pressurePa === 101_325 ? '101,325 pascals at sea level' : `${num(a.pressurePa / 101_325, 3)} times Earth’s at sea level` : a.pressurePa >= 0.1 ? `${num(a.pressurePa, 3)} pascals, Earth’s is 101,325` : 'too low to notice'}.</p>}
      {(a.note || a.basis) && <p className="note">{[a.note && a.note[0].toUpperCase() + a.note.slice(1), a.basis && 'Shares are estimates'].filter(Boolean).join('. ')}.</p>}
    </div>
  )
}

const LENSES: { body: string; key: keyof Lenses; icon: typeof Flame; on: string; off: string }[] = [
  { body: 'mercury', key: 'heat', icon: Flame, on: 'Show surface temperature', off: 'Show true colour' },
  { body: 'venus', key: 'bare', icon: Layers2, on: 'Look beneath the clouds', off: 'Bring back the clouds' },
  { body: 'mars', key: 'storm', icon: Tornado, on: 'Raise a global dust storm', off: 'Let the dust settle' },
]

function Lens({ id }: { id: string }) {
  const lenses = useStore((s) => s.lenses)
  const l = LENSES.find((x) => x.body === id)
  if (id === 'saturn') return <button type="button" className="button wide" onClick={() => go('saturn-rings')}><LocateFixed size={16} strokeWidth={1.6} aria-hidden />Fly into the rings</button>
  if (!l) return null
  const on = lenses[l.key]
  return (
    <>
      <button type="button" className="button wide" aria-pressed={on} onClick={() => { useStore.setState({ lenses: { ...lenses, [l.key]: !on } }); go(id) }}><l.icon size={16} strokeWidth={1.6} aria-hidden />{on ? l.off : l.on}</button>
      {l.key === 'heat' && on && <div className="heat"><i aria-hidden /><span>{celsius(100)}</span><span>{celsius(700)}</span><p className="note">Modelled from how high the Sun stands. The night side is shown at one temperature.</p></div>}
      {l.key === 'storm' && on && <p className="note">Storms of this size happen every few years. This one is drawn from noise and does not copy a real event.</p>}
    </>
  )
}

/** Actions that work for any body. */
function Tools({ id, orbit }: { id: string; orbit: boolean }) {
  const { settings, setSetting, compare, set } = usePick('settings', 'setSetting', 'compare', 'set')
  return (
    <div className="tools">
      <button type="button" className="button" onClick={() => set({ measure: { a: id, b: null }, event: null })}><Ruler size={16} strokeWidth={1.6} aria-hidden />Measure</button>
      <button type="button" className="button" onClick={() => set({ compare: compare.includes(id) ? compare : [id, ...compare].slice(0, 6), dialog: 'compare' })}><Scale size={16} strokeWidth={1.6} aria-hidden />Compare</button>
      {orbit && <button type="button" className="button" aria-pressed={settings.orbitDetails} onClick={() => setSetting('orbitDetails', !settings.orbitDetails)}><Orbit size={16} strokeWidth={1.6} aria-hidden />Orbit</button>}
    </div>
  )
}

export const Links = ({ items }: { items: { id: string; name: string; note?: string }[] }) => (
  <ul className="links">{items.map((i) => <li key={i.id}><button type="button" onClick={() => go(i.id)}><span>{i.name}</span>{i.note && <small>{i.note}</small>}</button></li>)}</ul>
)

/** What the drawn surface leaves out, worked out from the map itself. */
/** Maps by Solar System Scope, whose makers retouch colour and fill gaps by hand. */
const RETOUCHED = ['mercury', 'venus', 'earth', 'moon', 'mars']

function mapNote(b: Body): string | null {
  if (b.kind === 'probe') return 'Shown as a marker. The craft itself would be far too small to see.'
  if (b.look.style === 'sun') return null
  const m = b.look.texture ? MAPS[b.look.texture] : undefined
  if (!m) return b.look.normal ? 'The relief is measured. No colour map is bundled, so the ground is one plain colour.' : 'No detailed map exists or is bundled, so the surface is drawn plain.'
  const parts = [m.unmapped && m.unmapped > 0.05 ? `Spacecraft have mapped about ${Math.round((1 - m.unmapped) * 100)} percent of it. The rest is left plain.` : '', m.mono ? 'The map is black and white, tinted to its average colour.' : '',
    RETOUCHED.includes(b.id) ? 'The map’s colours are tuned for looks, and its makers filled small gaps with invented terrain.' : b.look.style === 'gas' ? 'The clouds are a snapshot and do not change with the date.' : '']
  return parts.join(' ').trim() || null
}

function Filtered({ groups, text, query }: { groups: Group[]; text: { title: string; body: string }[]; query: string }) {
  const q = plain(query)
  const lines = groups.flatMap((g) => g.lines.filter((l) => plain(`${g.title} ${l.label} ${l.help ?? ''} ${l.value}`).includes(q)))
  const words = text.filter((t) => plain(`${t.title} ${t.body}`).includes(q))
  if (!lines.length && !words.length) return <p className="note p-5">Nothing on this page mentions “{query}”.</p>
  return <div className="px-5 pb-6">{lines.length > 0 && <Lines lines={lines} />}{words.map((w) => <p key={w.body} className="prose">{w.body}</p>)}</div>
}

function BodyPanel({ id, place }: { id: string; place?: string }) {
  const nowMs = useStore((s) => s.nowMs)
  const focus = useStore((s) => s.focus)
  const c = useCatalogue()
  const [query, setQuery] = useState('')
  const quick = useDeferredValue(query)
  const e = engine(), s = e?.world.states.get(id)
  const f = FACTS[id] as Facts | undefined
  const mode = useStore((s) => s.mode)
  const inSky = useBodySky(id)
  const missions = useMemo(() => missionsTo(id), [id])
  const moons = useMemo(() => {
    const known = CORE_BODIES.filter((b) => b.parent === id).sort((a, b) => b.radii[0] - a.radii[0])
    return { known, more: (c?.moons ?? []).filter((m) => m.parent === id && !known.some((k) => k.id === m.id)) }
  }, [id, c])
  if (!e || !s) return null
  const b = s.body, hidden = s.hidden
  const d = describe(e.world, s, nowMs)
  const feature = FEATURES.find((x) => x.id === place)
  const places = featuresOf(id)
  const probe = MISSIONS.find((m) => m.probe === id)
  const groups = [d.live, ...(inSky ? [inSky] : []), d.physical, ...(d.orbit ? [d.orbit] : [])]
  const skySection = inSky && !hidden && id !== 'saturn-rings' && <Section key={mode} title={inSky.title} open={mode === 'sky'}><Lines lines={inSky.lines} />{inSky.note && <p className="note">{inSky.note}</p>}</Section>
  const text = [...(f ? [{ title: '', body: f.intro }, ...f.facts.map((x) => ({ title: 'Facts', body: x })), ...(f.formation ? [{ title: 'Formation', body: f.formation }] : []), ...(f.habitability ? [{ title: 'Life', body: f.habitability }] : []), ...(f.history ?? []).map(([w, x]) => ({ title: 'History', body: `${w}: ${x}` }))] : []), ...places.map((p) => ({ title: 'Places', body: `${p.name}: ${p.note}` })), ...missions.map((m) => ({ title: 'Missions', body: `${m.name} (${m.launched.slice(0, 4)}): ${m.note}` }))]
  const siblings = b.parent ? CORE_BODIES.filter((x) => x.parent === b.parent && x.id !== id).sort((x, y) => y.radii[0] - x.radii[0]).slice(0, 6) : []
  const caveat = [f?.caveat, mapNote(b)].filter(Boolean).join(' ')
  const sources = [...new Set(groups.flatMap((g) => g.lines.map((l) => l.source)).filter((x): x is string => !!x))]
  return (
    <>
      <PanelHead title={feature?.name ?? b.name} type={feature ? <>{feature.kind} on <button type="button" onClick={() => go(id)}>{id === 'moon' ? 'the Moon' : b.name}</button></> : <>{typeOf(b)}{s.parent && id !== 'saturn-rings' && <> orbiting <button type="button" onClick={() => go(s.parent!.body.id)}>{s.parent.body.name}</button></>}</>} />
      <div className="scroll" key={id}>
        <div className="intro">
          {feature ? <p className="lead">{feature.note}</p> : f ? <p className="lead">{f.intro}</p> : probe ? <p className="lead">{probe.note}</p> : <p className="lead">{plainIntro(b)}</p>}
          {mode === 'solar' && focus !== id && !hidden && <button type="button" className="button wide primary" onClick={() => go(place ?? id)}><LocateFixed size={16} strokeWidth={1.6} aria-hidden />Go to {b.name}</button>}
          {hidden && <p className="note">Not launched yet on this date. <button type="button" className="link" onClick={() => { const m = probe ?? MISSIONS[0]; e.clock.glide(isoMs(m.targets[0]?.when ?? m.launched)) }}>Go to its first encounter</button></p>}
          {feature && GROUNDS.includes(id) && <button type="button" className="button wide" onClick={() => { useStore.setState({ place: { body: id, lat: feature.lat, lon: feature.lon, name: feature.name } }); void e.travel('sky') }}><Eye size={16} strokeWidth={1.6} aria-hidden />Look at the sky from here</button>}
          {!feature && !hidden && inSky && id !== 'saturn-rings' && <Views id={id} />}
          {!feature && !hidden && mode === 'solar' && <Tools id={id} orbit={!!d.orbit} />}
          {!feature && <Lens id={id} />}
          {!feature && <Gallery id={id} />}
          <input type="search" className="panel-filter" value={query} onChange={(ev) => setQuery(ev.target.value)} placeholder={`Find in ${b.name}`} aria-label={`Find in ${b.name}`} />
        </div>
        {quick.trim() ? <Filtered groups={groups} text={text} query={quick.trim()} /> : (
          <>
            {mode === 'sky' && skySection}
            {!hidden && <Section title={d.live.title} open><Lines lines={d.live.lines} />{d.live.note && <p className="note">{d.live.note}</p>}</Section>}
            {mode !== 'sky' && skySection}
            {d.physical.lines.length > 0 && <Section title={d.physical.title} open><Lines lines={d.physical.lines} /></Section>}
            {f?.atmosphere && <Section title="Atmosphere"><Air a={f.atmosphere} /></Section>}
            {d.orbit && <Section title={d.orbit.title}><Lines lines={d.orbit.lines} /><p className="note">{d.orbit.note}</p></Section>}
            {moons.known.length + moons.more.length > 0 && (
              <Section title="Moons" aside={num(moons.known.length + moons.more.length)}>
                <Links items={moons.known.map((m) => ({ id: m.id, name: m.name, note: `${num(m.radii[0] * 2, 3)} km wide` }))} />
                {moons.more.length > 0 && <details className="more"><summary>{moons.more.length} smaller moons</summary><Links items={moons.more.map((m) => ({ id: m.id, name: m.name, note: m.year ? `found ${m.year}` : undefined }))} /></details>}
              </Section>
            )}
            {places.length > 0 && <Section title="Places to visit"><Links items={places.map((p) => ({ id: p.id, name: p.name, note: p.kind }))} /></Section>}
            {f && f.facts.length > 0 && <Section title="Worth knowing" open><ul className="facts">{f.facts.map((x) => <li key={x}>{x}</li>)}</ul></Section>}
            {f?.habitability && <Section title="Could anything live here?"><p className="prose">{f.habitability}</p></Section>}
            {f?.formation && <Section title="How it formed"><p className="prose">{f.formation}</p></Section>}
            {(f?.history || b.discovered) && <Section title="Discovery and history"><Timeline rows={[...(b.discovered && !f?.history?.some(([w]) => w === String(b.discovered!.year)) ? [[String(b.discovered.year), b.small ? 'First recorded observation.' : `Discovered${b.discovered.by ? ` by ${b.discovered.by}` : ''}.`] as [string, string]] : []), ...(f?.history ?? [])]} />{b.designation && <p className="note">Catalogue name: {b.designation}</p>}</Section>}
            {probe && <Section title="Mission" open><MissionBody m={probe} /></Section>}
            {missions.length > 0 && <Section title="Spacecraft that went there" aside={num(missions.length)}><Links items={missions.map((m) => ({ id: m.probe ?? `mission:${m.id}`, name: m.name, note: m.targets.find((t) => t.body === id)!.when.slice(0, 4) }))} /></Section>}
            {siblings.length > 0 && <Section title={`Other moons of ${s.parent!.body.name}`}><Links items={siblings.map((m) => ({ id: m.id, name: m.name }))} /></Section>}
            <Section title="Sources and limits">{caveat && <p className="prose">{caveat}</p>}<ul className="sources">{sources.map((x) => <li key={x}>{x}</li>)}{f && <li>Descriptions follow NASA and ESA mission results</li>}</ul></Section>
          </>
        )}
      </div>
    </>
  )
}

function plainIntro(b: Body): string {
  if (b.id === 'saturn-rings') return 'You are among the ice of Saturn’s B ring. Most pieces run from the size of a pebble to that of a house. They circle the planet every eight hours or so, and those farther out slip slowly behind.'
  if (b.small) {
    const s = b.small
    return [s.pha ? 'Its orbit comes close enough to Earth’s, and it is large enough, for astronomers to keep a careful watch.' : s.neo ? 'Its orbit brings it into Earth’s neighbourhood.' : s.class === 'TJN' ? 'It shares Jupiter’s orbit, held near a stable point 60 degrees ahead of or behind the planet.' : s.class === 'TNO' ? 'One of the icy worlds beyond Neptune.' : s.class === 'HYA' ? 'It came from another star system and will not return.' : b.kind === 'comet' ? 'A small body of ice and dust that grows a tail when the Sun warms it.' : 'One of the rocky bodies that never became a planet.'].join(' ')
  }
  if (b.minor) return 'One of many small moons that no spacecraft has seen up close.'
  return b.parent ? `A moon of ${CORE_BODIES.find((x) => x.id === b.parent)?.name}.` : ''
}

const Timeline = ({ rows }: { rows: [string, string][] }) => <dl className="timeline">{rows.map(([w, x]) => <div key={w + x}><dt>{w}</dt><dd>{x}</dd></div>)}</dl>

function MissionBody({ m }: { m: Mission }) {
  const name = (id: string) => CORE_BODIES.find((b) => b.id === id)?.name ?? engine()?.catalogue?.smallById.get(id)?.name ?? id
  return (
    <>
      <Lines lines={[{ label: 'Flown by', value: m.agency }, { label: 'Launched', value: isoText(m.launched) }, { label: m.ended ? 'Ended' : 'Status', value: m.ended ? isoText(m.ended) : 'Not ended, as of December 2026' }]} />
      <ul className="stops">
        {m.targets.map((t) => (
          <li key={t.body + t.when}><button type="button" title="See the sky on that day" onClick={() => { const e = engine(); if (!e) return; useStore.setState({ playing: false }); e.clock.glide(isoMs(t.when)); e.goTo(t.body) }}><span>{name(t.body)}</span><small>{isoText(t.when)}</small><em>{t.what}</em></button></li>
        ))}
      </ul>
    </>
  )
}

export function PanelHead({ title, type }: { title: string; type: ReactNode }) {
  return (
    <header className="panel-head">
      <div><h2>{title}</h2><p>{type}</p></div>
      <CloseButton label="Close details" onClick={() => engine()?.select(null)} />
    </header>
  )
}

export function InfoPanel() {
  const selected = useStore((s) => s.selected)
  if (!selected) return null
  if (selected.startsWith('mission:')) {
    const m = MISSIONS.find((x) => `mission:${x.id}` === selected)
    return m ? <><PanelHead title={m.name} type={<><Rocket size={13} aria-hidden className="mr-1 inline" />Mission</>} /><div className="scroll"><div className="intro"><p className="lead">{m.note}</p></div><div className="px-5 pb-6"><MissionBody m={m} /></div></div></> : null
  }
  if (/^(star|dso|con):/.test(selected)) return <SkyPanel id={selected} />
  const [id] = selected.split('/')
  return <BodyPanel key={id} id={id} place={selected.includes('/') ? selected : undefined} />
}
