import { CORE_BODIES } from '../data/bodies.ts'
import { MOON_ERROR_ARCMIN, PLANET_ERROR_ARCMIN } from '../data/accuracy.ts'
import { LIMITS, SOURCES } from '../data/sources.ts'
import { usePick } from '../state/store.ts'
import { CloseButton, Modal } from './parts.tsx'

const out = { target: '_blank', rel: 'noopener noreferrer' }
const minutes = (a: number) => `${a}′`

export function SourcesDialog() {
  const { set } = usePick('set')
  const close = () => set({ dialog: null })
  const rows = [...Object.entries(PLANET_ERROR_ARCMIN).map(([id, e]) => ({ id, e })), { id: 'moon', e: MOON_ERROR_ARCMIN }]
  return (
    <Modal label="Sources and accuracy" onClose={close} className="compare model sources">
      <header><h2>Sources and accuracy</h2><CloseButton onClick={close} /></header>
      <div className="scroll">
        {SOURCES.map((g) => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            <ul>{g.items.map((s) => <li key={s.name}><a href={s.url} {...out}>{s.name}</a>{s.licenceUrl ? <a className="licence" href={s.licenceUrl} {...out}>{s.licence}</a> : <span className="licence">{s.licence}</span>}<p>{s.used}</p></li>)}</ul>
          </section>
        ))}
        <section>
          <h3>How far off positions can be</h3>
          <p>Largest difference from JPL Horizons, in arcminutes. The full Moon is about 30 arcminutes wide.</p>
          <table className="model-table">
            <thead><tr><th scope="col">World</th><th scope="col">1950 to 2050</th><th scope="col">1000 BC to AD 3000</th></tr></thead>
            <tbody>{rows.map(({ id, e }) => <tr key={id}><th scope="row">{CORE_BODIES.find((b) => b.id === id)!.name}</th><td>{minutes(e[0])}</td><td>{minutes(e[1])}</td></tr>)}</tbody>
          </table>
        </section>
        <section>
          <h3>What is not real</h3>
          <ul className="limits">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
        </section>
      </div>
    </Modal>
  )
}
