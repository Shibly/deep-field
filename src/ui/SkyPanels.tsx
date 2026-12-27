import { type ReactNode, useMemo, useState } from 'react'
import { Eye, Rocket, Telescope } from 'lucide-react'
import type { Group } from '../data/describe.ts'
import { deepLines, fixedSky, skyGroup, starLines, starType } from '../data/describeSky.ts'
import { type DeepSky, GALAXY_ID, type SkyData, type Star, codeName, deepName, kindName, starDesignation, starName } from '../data/skydata.ts'
import { type Photo, photoSize, photoUrl } from '../data/photos.ts'
import { GALAXY, SKY_NOTES } from '../data/skyfacts.ts'
import { useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { Gallery, Lines, Links, PanelHead } from './InfoPanel.tsx'
import { num } from './format.ts'
import { CloseButton, Modal, Section } from './parts.tsx'
import { useSlowMs } from './SkyBrowser.tsx'
import { usePhotos, useSky } from './useCatalogue.ts'

const go = (id: string) => engine()?.goTo(id)

/** Buttons that show an object from Earth or carry the viewer to it. */
export function Views({ id, fly }: { id: string; fly?: boolean }) {
  const mode = useStore((s) => s.mode)
  const e = engine()
  const body = !id.includes(':')
  return (
    <div className="tools">
      {mode === 'sky'
        ? <button type="button" className="button primary" onClick={() => { const p = e?.planetarium; if (p) p.look(id, p.tracked === id) }}><Eye size={16} strokeWidth={1.6} aria-hidden />Look at it</button>
        : <button type="button" className={`button ${body || mode === 'deep' ? '' : 'primary'}`} onClick={() => void e?.travel('sky', id)}><Eye size={16} strokeWidth={1.6} aria-hidden />See it in the sky</button>}
      {body && mode === 'sky' && <button type="button" className="button" onClick={() => void e?.travel('solar', id)}><Rocket size={16} strokeWidth={1.6} aria-hidden />Go there</button>}
      {fly && <button type="button" className={`button ${mode === 'deep' ? 'primary' : ''}`} onClick={() => (mode === 'deep' ? go(id) : void e?.travel('deep', id))}><Rocket size={16} strokeWidth={1.6} aria-hidden />Fly there</button>}
    </div>
  )
}

/** Where a body stands in the observer's sky. */
export function useBodySky(id: string): Group | null {
  const ms = useSlowMs(20_000), place = useStore((s) => s.place), sky = useSky()
  const w = engine()?.world
  return useMemo(() => (w && !id.includes(':') && id !== place.body ? skyGroup(w, id, ms, place, sky) : null), [w, id, ms, place, sky])
}
function useFixedSky(x: { ra: number; dec: number } | null): Group | null {
  const ms = useSlowMs(20_000), place = useStore((s) => s.place)
  const w = engine()?.world
  return useMemo(() => (w && x ? fixedSky(w, x, ms, place) : null), [w, x, ms, place])
}

const SkySection = ({ g }: { g: Group | null }) => g && <Section title={g.title} open><Lines lines={g.lines} />{g.note && <p className="note">{g.note}</p>}</Section>
const Sources = ({ children }: { children: ReactNode }) => <Section title="Sources and limits">{children}</Section>
const unique = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))]

function StarPanel({ s, sky }: { s: Star; sky: SkyData }) {
  const g = useFixedSky(s), con = sky.con.get(s.con), name = starName(s, sky.con), other = starDesignation(s, sky.con), lines = starLines(s)
  return (
    <>
      <PanelHead title={name} type={<>{starType(s)} in {con ? <button type="button" onClick={() => go(`con:${con.id}`)}>{con.name}</button> : s.con}</>} />
      <div className="scroll">
        <div className="intro">
          {SKY_NOTES[s.id] && <p className="lead">{SKY_NOTES[s.id]}</p>}
          <Views id={s.id} fly={!!s.distPc} />
        </div>
        <Section title="The star" open><Lines lines={[...lines, ...(s.name && other ? [{ label: 'Also called', value: other }] : []), ...(s.hip ? [{ label: 'Hipparcos number', value: `HIP ${s.hip}` }] : [])]} /></Section>
        <SkySection g={g} />
        <Sources><ul className="sources">{unique(lines.map((l) => l.source)).map((x) => <li key={x}>{x}</li>)}<li>Close pairs of stars are listed as one point</li></ul></Sources>
      </div>
    </>
  )
}

const Credit = ({ p }: { p: Photo }) => <a href={p.page} target="_blank" rel="noreferrer">{p.credit}</a>

/** The photograph the scene itself is drawn with. Its licence asks for the credit to be in plain sight. */
function Portrait({ code, name }: { code: string; name: string }) {
  const book = usePhotos(), [open, setOpen] = useState(false)
  const own = book?.[code]
  if (!own) return null
  const host = own.inside ? own.inside : code, p = book[host]
  const size = (n: number) => (p.aspect >= 1 ? { width: n, height: Math.round(n / p.aspect) } : { width: Math.round(n * p.aspect), height: n })
  const small = photoSize(p, 700), large = photoSize(p, 2048, 2048), title = p.title || name
  return (
    <figure>
      <button type="button" className="portrait" onClick={() => setOpen(true)} aria-label={`Enlarge: ${title}`}><img src={photoUrl(host, small)} alt={title} {...size(small)} /></button>
      <figcaption className="credit"><Credit p={p} /></figcaption>
      {open && (
        <Modal label={title} onClose={() => setOpen(false)} className="photo">
          <img src={photoUrl(host, large)} alt={title} {...size(large)} />
          <footer><div><b>{title}</b><small><Credit p={p} /></small></div><CloseButton onClick={() => setOpen(false)} /></footer>
        </Modal>
      )}
    </figure>
  )
}

/** What in the scene is measured and what is filled in, for this object. */
function caveat(d: DeepSky, photo: Photo | undefined) {
  if (!photo) return d.kind === 'galaxy' ? 'There is no photograph of it here, so the scene shows a soft disc with the right place, width and tilt. Its spiral arms are a generic pattern.' : d.kind === 'open' ? 'Its stars come from the star catalogue.' : 'There is no photograph of it here, so the scene shows a soft glow with the right place and width.'
  if (d.kind === 'galaxy' || d.kind === 'group') return 'From here you see the photograph itself. In deep space it is laid on a thin disc tilted to match its outline. Which edge is nearer, and how thick it is, are guesses.'
  if (d.kind === 'nebula' || d.kind === 'remnant') return 'From here you see the photograph itself. In deep space it gains depth that no picture can show, so its shape from the side is invented.'
  return 'The scene shows the photograph itself, always turned toward you.'
}

function DeepPanel({ d, sky }: { d: DeepSky; sky: SkyData }) {
  const g = useFixedSky(d), con = sky.con.get(d.con), name = deepName(d), lines = deepLines(d), photo = usePhotos()?.[d.code]
  const names = unique([d.messier ? `Messier ${d.messier}` : undefined, ...d.aliases, codeName(d)]).filter((x) => x !== name)
  return (
    <>
      <PanelHead title={name} type={<>{kindName(d)} in {con ? <button type="button" onClick={() => go(`con:${con.id}`)}>{con.name}</button> : d.con}</>} />
      <div className="scroll">
        <div className="intro">
          {SKY_NOTES[d.id] && <p className="lead">{SKY_NOTES[d.id]}</p>}
          <Views id={d.id} fly={!!d.distPc} />
          <Portrait code={d.code} name={name} />
          <Gallery id={d.id} />
        </div>
        <Section title="The object" open><Lines lines={lines} />{names.length > 0 && <p className="note">Also called {names.join(', ')}.</p>}</Section>
        <SkySection g={g} />
        <Sources>
          <p className="prose">{caveat(d, photo)} Photographs gather light for hours and often use colours the eye cannot see.</p>
          <ul className="sources">{unique(lines.map((l) => l.source)).map((x) => <li key={x}>{x}</li>)}</ul>
        </Sources>
      </div>
    </>
  )
}

function ConstellationPanel({ id, sky }: { id: string; sky: SkyData }) {
  const c = sky.con.get(id)!
  const at = useMemo(() => ({ ra: c.at[0], dec: c.at[1] }), [c])
  const g = useFixedSky(at)
  const stars = useMemo(() => sky.stars.filter((s) => s.con === id && (s.name || s.bayer)).slice(0, 8), [sky, id])
  const deep = useMemo(() => sky.deep.filter((d) => d.con === id && (d.messier || d.name)).slice(0, 12), [sky, id])
  return (
    <>
      <PanelHead title={c.name} type={<>Constellation, {c.en}</>} />
      <div className="scroll">
        <div className="intro"><Views id={`con:${id}`} /></div>
        <SkySection g={g} />
        <Section title="Brightest stars" open><Links items={stars.map((s) => ({ id: s.id, name: starName(s, sky.con), note: `magnitude ${s.mag.toFixed(1).replace('-', '−')}` }))} /></Section>
        {deep.length > 0 && <Section title="Nebulae, clusters and galaxies" open aside={num(deep.length)}><Links items={deep.map((d) => ({ id: d.id, name: deepName(d), note: kindName(d) }))} /></Section>}
        <Sources><p className="prose">Its stars lie at very different distances and only seem to belong together from here. The lines follow one common Western drawing. Other cultures draw the sky differently.</p><ul className="sources"><li>Lines from d3-celestial, boundaries from the IAU</li></ul></Sources>
      </div>
    </>
  )
}

function GalaxyPanel() {
  const mode = useStore((s) => s.mode)
  return (
    <>
      <PanelHead title={GALAXY.name} type={GALAXY.type} />
      <div className="scroll">
        <div className="intro"><p className="lead">{GALAXY.intro}</p><div className="tools"><button type="button" className="button primary" onClick={() => go(GALAXY_ID)}><Telescope size={16} strokeWidth={1.6} aria-hidden />{mode === 'deep' ? 'See all of it' : 'See it from outside'}</button></div></div>
        <Section title="The galaxy" open><Lines lines={GALAXY.lines.map(([label, value, source]) => ({ label, value, source, basis: 'estimated' }))} /></Section>
        <Sources><p className="prose">{GALAXY.caveat}</p><ul className="sources">{unique(GALAXY.lines.map((l) => l[2])).map((x) => <li key={x}>{x}</li>)}<li>Spiral arms after Reid et al. 2019</li></ul></Sources>
      </div>
    </>
  )
}

export function SkyPanel({ id }: { id: string }) {
  const sky = useSky()
  if (id === GALAXY_ID) return <GalaxyPanel />
  if (!sky) return <p className="note p-5">Loading the star catalogue</p>
  const s = sky.star.get(id), d = sky.deepById.get(id)
  if (s) return <StarPanel key={id} s={s} sky={sky} />
  if (d) return <DeepPanel key={id} d={d} sky={sky} />
  return sky.con.has(id.slice(4)) ? <ConstellationPanel key={id} id={id.slice(4)} sky={sky} /> : null
}
