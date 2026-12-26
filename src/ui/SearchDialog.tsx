import { useMemo, useRef, useState } from 'react'
import { search } from '../data/search.ts'
import { useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { startTour } from './tour.ts'
import { Modal, PHONE } from './parts.tsx'
import { useIndex } from './useCatalogue.ts'

const IDEAS = ['earth', 'saturn-rings', 'europa', 'mars/olympus-mons', 'halley', 'voyager-1', 'apophis', 'pluto']

export function SearchDialog() {
  const index = useIndex()
  const ready = useStore((s) => s.catalogueReady)
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null)
  const results = useMemo(() => (q.trim() ? search(index, q) : IDEAS.flatMap((id) => index.find((e) => e.id === id) ?? [])), [index, q])
  const close = () => useStore.setState({ dialog: null })
  const choose = (id: string) => { close(); if (id.startsWith('tour:')) { startTour(id.slice(5)); return } engine()?.goTo(id); useStore.setState({ rightOpen: true, ...(matchMedia(PHONE).matches && { leftOpen: false }) }) }
  const move = (i: number) => { const n = Math.max(0, Math.min(results.length - 1, i)); setAt(n); list.current?.children[n]?.scrollIntoView({ block: 'nearest' }) }
  return (
    <Modal label="Search" onClose={close} className="search" focus={input}>
      <input
        ref={input} type="search" value={q} placeholder="Planets, stars, comets, missions, craters" aria-label="Search everything" role="combobox" aria-expanded aria-controls="found" aria-activedescendant={results[at] ? `found-${at}` : undefined} autoComplete="off" spellCheck={false}
        onChange={(e) => { setQ(e.target.value); setAt(0) }}
        onKeyDown={(e) => {
          // Browsers use Escape to empty a search field first, which here would take two presses to leave.
          if (e.key === 'Escape') { e.preventDefault(); close() } else if (e.key === 'ArrowDown') { e.preventDefault(); move(at + 1) } else if (e.key === 'ArrowUp') { e.preventDefault(); move(at - 1) } else if (e.key === 'Enter' && results[at]) { e.preventDefault(); choose(results[at].id) }
        }}
      />
      <ul id="found" ref={list} role="listbox" aria-label="Results">
        {results.map((e, i) => (
          <li key={e.id} id={`found-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => choose(e.id)}><span>{e.name}</span><small>{e.detail}</small></li>
        ))}
      </ul>
      {q.trim() && !results.length && <p className="note p-5">{ready ? `Nothing matches “${q.trim()}”. Try a shorter name or a catalogue number.` : 'Still loading asteroids and comets. Results will appear here in a moment.'}</p>}
    </Modal>
  )
}
