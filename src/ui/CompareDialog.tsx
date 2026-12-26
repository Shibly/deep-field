import { useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { CORE_BODIES } from '../data/bodies.ts'
import { axialTilt, physical, rotationHours } from '../data/derive.ts'
import { FACTS } from '../data/facts.ts'
import type { Body } from '../data/types.ts'
import { lapDays } from '../data/describe.ts'
import { averageKm } from '../data/model.ts'
import { currentOrbit } from '../engine/orbits.ts'
import { AU, DEG, cross } from '../ephemeris/vec.ts'
import { usePick } from '../state/store.ts'
import { BodyPicker } from './BodyPicker.tsx'
import { engine } from './engineRef.ts'
import { celsius, degrees, duration, num } from './format.ts'
import { drawGlobe, globeMap, ringMap } from './globe.ts'
import { CloseButton, Modal } from './parts.tsx'
import { useCatalogue } from './useCatalogue.ts'

const MOST = 6
const IDEAS = ['earth', 'mars', 'venus', 'mercury', 'jupiter', 'saturn', 'uranus', 'neptune', 'moon', 'titan', 'pluto', 'sun']
const EARTH_KG = 5.972168e24

interface Row { title: string; help?: string; of: (id: string) => number | null | undefined; text: (v: number) => string; /** Bars measure from here. */ zero?: number }

/** Bodies drawn side by side at one true scale, standing on a common line. */
function Lineup({ bodies, tilts }: { bodies: Body[]; tilts: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => { const w = new ResizeObserver(() => setWidth(box.current?.clientWidth ?? 0)); w.observe(box.current!); return () => w.disconnect() }, [])
  const height = width < 560 ? 170 : 250
  const layout = useMemo(() => {
    if (!width) return []
    const gap = 26, wide = bodies.map((b) => (b.id === 'saturn' ? 2.36 : 1) * b.radii[0] * 2)
    const need = wide.reduce((a, b) => a + b, 0), room = width - gap * (bodies.length + 1)
    const k = Math.min(room / need, (height - 24) / Math.max(...bodies.map((b) => b.radii[0] * 2)))
    // Room left over is shared, and tiny bodies still get space for their names.
    const slots = wide.map((w) => Math.max(w * k, Math.min(74, room / bodies.length)))
    const shrink = Math.min(1, room / slots.reduce((a, b) => a + b, 0)), kk = k * shrink
    const used = slots.reduce((a, b) => a + b * shrink, 0) + gap * (bodies.length - 1)
    let x = (width - used) / 2
    return bodies.map((_, i) => { const w = slots[i] * shrink, c = x + w / 2; x += w + gap; return { x: c, r: Math.max(0.75, bodies[i].radii[0] * kk), w } })
  }, [bodies, width, height])
  useEffect(() => {
    let live = true
    const el = ref.current
    if (!el || !layout.length) return
    void Promise.all([Promise.all(bodies.map(globeMap)), bodies.some((b) => b.id === 'saturn') ? ringMap() : null]).then(([maps, ring]) => {
      if (!live) return
      const dpr = Math.min(devicePixelRatio || 1, 2)
      el.width = width * dpr; el.height = height * dpr
      const g = el.getContext('2d')!
      bodies.forEach((b, i) => { const p = layout[i]; if (p) drawGlobe(g, b, maps[i], ring, p.x * dpr, (height / 2) * dpr, p.r * dpr, tilts[i]) })
    })
    return () => { live = false }
  }, [bodies, layout, width, height, tilts])
  return (
    <div ref={box} className="lineup">
      <canvas ref={ref} style={{ width, height }} role="img" aria-label={`${bodies.map((b) => b.name).join(', ')} drawn at the same scale`} />
      <div className="lineup-names">{layout.map((p, i) => bodies[i] && <span key={bodies[i].id} style={{ left: p.x }}>{bodies[i].name}</span>)}</div>
    </div>
  )
}

export function CompareDialog() {
  const { compare, set } = usePick('compare', 'set')
  const c = useCatalogue()
  const e = engine()!
  const nowMs = useMemo(() => e.clock.ms, [e])
  const states = useMemo(() => compare.filter((id) => e.activate(id)).map((id) => e.world.get(id)), [compare, e, c])
  const orbits = useMemo(() => new Map(states.map((s) => [s.body.id, s.body.kind === 'star' || s.body.kind === 'probe' ? null : currentOrbit(s, nowMs)])), [states, nowMs])
  const physics = useMemo(() => new Map(states.map((s) => [s.body.id, physical(s.body)])), [states])
  const bodies = useMemo(() => states.map((s) => s.body), [states])
  const tiltOf = (id: string) => { const s = e.world.get(id), o = orbits.get(id); return o ? axialTilt(s.body, s.orientation, cross(o.toPeri, o.ahead)) : null }
  const tilts = useMemo(() => bodies.map((b) => (tiltOf(b.id) ?? 0) * DEG), [bodies, orbits])
  const sunward = (id: string) => { const s = e.world.get(id); const o = orbits.get(s.parent ? s.parent.body.id : id) ?? (s.parent ? currentOrbit(s.parent, nowMs) : null); if (!o || !(o.a > 0)) return null
    // The orbit of this moment wobbles by a fraction of a percent, so planets are averaged over a whole one.
    const p = s.parent ?? s, planet = CORE_BODIES.some((b) => b.id === p.body.id) ? averageKm(p.body.id, lapDays(p, o, nowMs) / 365.25) * 1000 : o.a
    return planet / AU
  }
  const rows: Row[] = [
    { title: 'Diameter', of: (id) => physics.get(id)!.size.value, text: (v) => `${num(v, 5)} km` },
    { title: 'Mass', help: 'Earth is 1', of: (id) => { const m = physics.get(id)!.mass?.value; return m && m / EARTH_KG }, text: (v) => (v < 0.001 ? num(v, 2) : num(v, 4)) },
    { title: 'Density', help: 'Water is 1', of: (id) => { const d = physics.get(id)!.density?.value; return d && d / 1000 }, text: (v) => `${num(v, 3)} g/cm³` },
    { title: 'Surface gravity', help: 'Earth is 1 g', of: (id) => { const g = physics.get(id)!.gravity?.value; return g && g / 9.798 }, text: (v) => `${num(v, 3)} g` },
    { title: 'Escape velocity', of: (id) => physics.get(id)!.escape?.value, text: (v) => `${num(v, 3)} km/s` },
    { title: 'Temperature', help: 'Bars start at absolute zero', of: (id) => { const t = FACTS[id]?.temperature; return t && (t.mean ?? (t.min !== undefined && t.max !== undefined ? (t.min + t.max) / 2 : undefined)) }, text: celsius },
    { title: 'One rotation', help: 'Against the stars', of: (id) => { const h = rotationHours(e.world.get(id).body, orbits.get(id)?.periodDays)?.value; return h && Math.abs(h) }, text: (v) => duration(v * 3600) },
    { title: 'Axial tilt', of: tiltOf, text: (v) => degrees(v) },
    { title: 'Distance from the Sun', help: 'On average', of: sunward, text: (v) => `${num(v, 4)} au` },
    { title: 'One orbit', of: (id) => { const o = orbits.get(id), p = o && lapDays(e.world.get(id), o, nowMs); return p && Number.isFinite(p) ? p : null }, text: (v) => duration(v * 86_400) },
    { title: 'Orbit eccentricity', help: '0 is a circle', of: (id) => orbits.get(id)?.e, text: (v) => v.toFixed(3) },
    { title: 'Known moons drawn here', of: (id) => CORE_BODIES.filter((b) => b.parent === id).length + (c?.moons.filter((m) => m.parent === id && !CORE_BODIES.some((b) => b.id === m.id)).length ?? 0), text: (v) => num(v) },
  ]
  const close = () => set({ dialog: null })
  return (
    <Modal label="Compare worlds" onClose={close} className="compare">
      <header><h2>Compare worlds</h2><CloseButton onClick={close} /></header>
      <div className="scroll">
        <div className="chips">
          {bodies.map((b) => <span key={b.id} className="chip">{b.name}<button type="button" aria-label={`Remove ${b.name}`} disabled={bodies.length <= 2} onClick={() => set({ compare: compare.filter((x) => x !== b.id) })}><X size={14} aria-hidden /></button></span>)}
          {bodies.length < MOST && <BodyPicker label="Add a world" onPick={(id) => set({ compare: [...compare, id] })} skip={compare} ideas={IDEAS} />}
        </div>
        <Lineup bodies={bodies} tilts={tilts} />
        <div className="charts">
          {rows.map((r) => {
            const values = bodies.map((b) => r.of(b.id) ?? null)
            const top = Math.max(...values.map((v) => v ?? 0))
            return (
              <table key={r.title}>
                <caption>{r.title}{r.help && <small>{r.help}</small>}</caption>
                <tbody>
                  {bodies.map((b, i) => {
                    const v = values[i]
                    return <tr key={b.id}><th scope="row">{b.name}</th><td className="bar" aria-hidden><i style={{ width: v && top ? `${(v / top) * 100}%` : 0 }} /></td><td>{v === null ? 'Unknown' : r.text(v)}</td></tr>
                  })}
                </tbody>
              </table>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}
