import { useMemo, useState } from 'react'
import { CORE_BODIES } from '../data/bodies.ts'
import { usePick } from '../state/store.ts'
import { averageKm, length, likeness, walk } from '../data/model.ts'
import { CloseButton, Modal } from './parts.tsx'

/** Length of each year, only to know how long a stretch to look for the nearest and farthest points in. */
const PLANETS = Object.entries({ mercury: 0.24, venus: 0.62, earth: 1, mars: 1.88, jupiter: 11.9, saturn: 29.5, uranus: 84, neptune: 165, pluto: 248 })
const SUN_KM = CORE_BODIES.find((b) => b.id === 'sun')!.radii[0] * 2
const PROXIMA_KM = 4.246 * 9.4607e12
/** The Solar System shrunk to a chosen size, for laying out in a street or a field. */
export function ModelDialog() {
  const { set } = usePick('set')
  const [size, setSize] = useState(Math.log10(1000))
  const sun = 10 ** size, k = sun / SUN_KM
  const worlds = useMemo(() => PLANETS.map(([id, years]) => ({ b: CORE_BODIES.find((x) => x.id === id)!, km: averageKm(id, years) })), [])
  const rows = worlds.map(({ b, km }) => ({ b, wide: b.radii[0] * 2 * k, away: km * k }))
  const close = () => set({ dialog: null })
  return (
    <Modal label="Build a scale model" onClose={close} className="compare model">
      <header><h2>Build a scale model</h2><CloseButton onClick={close} /></header>
      <div className="scroll">
        <label className="model-size">
          <span>If the Sun were <b>{length(sun)}</b> wide, like {likeness(sun)}</span>
          <input type="range" min={0} max={5} step={0.01} value={size} onChange={(x) => setSize(Number(x.target.value))} aria-valuetext={`${length(sun)}, like ${likeness(sun)}`} />
        </label>
        <table className="model-table">
          <thead><tr><th scope="col">World</th><th scope="col">Width</th><th scope="col">From the Sun</th></tr></thead>
          <tbody>
            {rows.map(({ b, wide, away }) => <tr key={b.id}><th scope="row"><i style={{ background: b.look.color }} aria-hidden />{b.name}</th><td>{length(wide)}<small>{likeness(wide)}</small></td><td>{length(away)}</td></tr>)}
            <tr><th scope="row"><i style={{ background: '#ff9d6b' }} aria-hidden />Proxima Centauri</th><td>{length(214_600 * k)}<small>{likeness(214_600 * k)}</small></td><td>{length(PROXIMA_KM * k)}</td></tr>
          </tbody>
        </table>
        <p className="note">Walking from the Sun to Neptune would take {walk(rows[7].away)}. Distances are averages. The width of Proxima Centauri is 0.154 of the Sun’s, measured by the Very Large Telescope.</p>
      </div>
    </Modal>
  )
}
