import { velocityOf } from '../data/describe.ts'
import { heliocentricPosition } from '../ephemeris/system.ts'
import { AU, dot, len, norm, sub } from '../ephemeris/vec.ts'
import { useStore } from '../state/store.ts'
import { BodyPicker } from './BodyPicker.tsx'
import { engine } from './engineRef.ts'
import { km, lightTime, num } from './format.ts'
import { CloseButton } from './parts.tsx'

const IDEAS = ['sun', 'moon', 'mars', 'jupiter', 'saturn', 'pluto', 'halley']

export function MeasureCard() {
  const m = useStore((s) => s.measure)
  const nowMs = useStore((s) => s.nowMs)
  const e = engine()
  if (!m || !e) return null
  const a = e.world.states.get(m.a), b = m.b ? e.world.states.get(m.b) : undefined
  if (!a) return null
  const close = () => useStore.setState({ measure: null })
  const pickFrom = (id: string) => { if (e.activate(id)) useStore.setState({ measure: { a: id, b: m.b === id ? null : m.b } }) }
  const pickTo = (id: string) => { if (e.activate(id)) useStore.setState({ measure: { a: m.a, b: id } }) }
  if (!b) return (
    <section className="card measure" aria-label="Measure a distance">
      <header><h2>From {a.body.name} to</h2><CloseButton onClick={close} /></header>
      <p>Click a world in the view, or type its name.</p>
      <BodyPicker label="Name of a world" onPick={pickTo} skip={[m.a]} ideas={IDEAS} />
    </section>
  )
  const find = (id: string) => e.world.states.get(id)?.body
  const gap = sub(heliocentricPosition(b.body, nowMs, find), heliocentricPosition(a.body, nowMs, find))
  const v = sub(velocityOf(e.world, b, nowMs), velocityOf(e.world, a, nowMs))
  const d = len(gap), closing = dot(v, norm(gap))
  return (
    <section className="card measure" aria-label="Distance">
      <header><h2>{a.body.name} to {b.body.name}</h2><CloseButton onClick={close} /></header>
      <p className="big">{d >= 0.1 * AU ? `${num(d / AU, 5)} au` : km(d)}</p>
      <dl className="lines">
        {d >= 0.1 * AU && <div><dt>In kilometres</dt><dd>{km(d)}</dd></div>}
        <div><dt>Light takes</dt><dd>{lightTime(d)}</dd></div>
        <div><dt>Relative speed</dt><dd>{num(len(v) / 1000, 4)} km/s</dd></div>
        <div><dt>{closing < 0 ? 'Getting closer by' : 'Moving apart by'}</dt><dd>{num(Math.abs(closing) / 1000, 3)} km/s</dd></div>
      </dl>
      <div className="pickers"><BodyPicker label="Change the start" onPick={pickFrom} skip={[m.a, b.body.id]} ideas={IDEAS} /><BodyPicker label="Change the end" onPick={pickTo} skip={[m.a, b.body.id]} ideas={IDEAS} /></div>
    </section>
  )
}
