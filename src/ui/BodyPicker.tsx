import { useId, useMemo, useState } from 'react'
import { search } from '../data/search.ts'
import { useIndex } from './useCatalogue.ts'

/** Type-ahead for choosing one body. Places and missions are left out, since they have no position of their own. */
export function BodyPicker({ label, onPick, skip = [], ideas }: { label: string; onPick: (id: string) => void; skip?: string[]; ideas: string[] }) {
  const all = useIndex()
  const index = useMemo(() => all.filter((e) => !/[:/]/.test(e.id)), [all])
  const id = useId()
  const [q, setQ] = useState(''), [at, setAt] = useState(0), [open, setOpen] = useState(false)
  const found = useMemo(() => (q.trim() ? search(index, q) : ideas.flatMap((i) => index.find((e) => e.id === i) ?? [])).filter((e) => e.id !== 'saturn-rings' && !skip.includes(e.id)).slice(0, 7), [index, q, skip, ideas])
  const pick = (x: string) => { onPick(x); setQ(''); setAt(0); setOpen(false) }
  return (
    <div className="picker">
      <input
        type="text" role="combobox" value={q} placeholder={label} aria-label={label} aria-expanded={open} aria-controls={id} aria-activedescendant={open && found[at] ? `${id}-${at}` : undefined} autoComplete="off" spellCheck={false}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAt(Math.min(found.length - 1, at + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)) }
          else if (e.key === 'Enter' && open && found[at]) { e.preventDefault(); pick(found[at].id) } else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
        }}
      />
      {open && (
        <ul id={id} role="listbox" aria-label={label}>
          {found.map((e, i) => <li key={e.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onPointerDown={(ev) => { ev.preventDefault(); pick(e.id) }}><span>{e.name}</span><small>{e.detail}</small></li>)}
          {!found.length && <li className="none">No body by that name</li>}
        </ul>
      )}
    </div>
  )
}
