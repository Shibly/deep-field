import { CELLS } from '../data/photos.ts'
import { useMemo, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { CORE_BODIES } from '../data/bodies.ts'
import { type SmallRow, smallDiameter } from '../data/catalogue.ts'
import { MISSIONS } from '../data/missions.ts'
import { plain } from '../data/search.ts'
import { useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { num } from './format.ts'
import { PHONE } from './parts.tsx'
import { useCatalogue } from './useCatalogue.ts'

/** `cell` is a square in the sheet of small photographs; a list that has any shows taller rows. */
export interface Item { id: string; name: string; color?: string; size?: string; children?: Item[]; cell?: number }

const go = (id: string) => { engine()?.goTo(id); useStore.setState({ rightOpen: true, ...(matchMedia(PHONE).matches && { leftOpen: false }) }) }
const pick = (kind: string) => CORE_BODIES.filter((b) => b.kind === kind)

function Row({ item, depth = 0 }: { item: Item; depth?: number }) {
  const selected = useStore((s) => s.selected === item.id)
  const inside = useStore((s) => !!item.children?.some((c) => c.id === s.selected))
  const [open, setOpen] = useState(false)
  const shown = open || inside
  return (
    <li>
      <div className="tree-row" data-selected={selected} style={{ paddingLeft: 10 + depth * 18 }}>
        <button type="button" className="tree-name" aria-current={selected} onClick={() => go(item.id)} title={item.name}>
          {item.cell === undefined
            ? <i style={{ background: item.color ?? '#a29f97' }} aria-hidden />
            : <i className="thumb" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}photos/thumbs.webp)`, backgroundPosition: `${((item.cell % CELLS) / (CELLS - 1)) * 100}% ${(Math.floor(item.cell / CELLS) / (CELLS - 1)) * 100}%` }} aria-hidden />}
          <span>{item.name}</span>
          {item.size && <small>{item.size}</small>}
        </button>
        {!!item.children?.length && (
          <button type="button" className="tree-toggle" aria-expanded={shown} aria-label={`Moons of ${item.name}`} onClick={() => setOpen(!shown)}>
            {item.children.length}<ChevronRight size={14} strokeWidth={1.8} aria-hidden className={shown ? 'rotate-90' : ''} />
          </button>
        )}
      </div>
      {shown && item.children && <LongList items={item.children} depth={depth + 1} />}
    </li>
  )
}

/** Height of a row in styles.css, which is taller under a thumb. */
const rowHeight = (tall: boolean) => (matchMedia(PHONE).matches ? (tall ? 52 : 44) : tall ? 44 : 30)
/** Renders only the rows in view once a list is long, so thousands of entries scroll freely. */
function LongList({ items, depth = 0 }: { items: Item[]; depth?: number }) {
  const [top, setTop] = useState(0)
  const box = useRef<HTMLUListElement>(null)
  const tall = items.some((i) => i.cell !== undefined)
  if (items.length <= 60) return <ul className={tall ? 'tall' : undefined}>{items.map((i) => <Row key={i.id} item={i} depth={depth} />)}</ul>
  const ROW = rowHeight(tall)
  const height = 330, first = Math.max(0, Math.floor(top / ROW) - 6), last = Math.min(items.length, first + Math.ceil(height / ROW) + 12)
  return (
    <ul ref={box} className={`long ${tall ? 'tall' : ''}`} style={{ height }} tabIndex={-1} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
      <li aria-hidden style={{ height: first * ROW }} />
      {items.slice(first, last).map((i) => <Row key={i.id} item={i} depth={depth} />)}
      <li aria-hidden style={{ height: (items.length - last) * ROW }} />
    </ul>
  )
}

export function Group({ title, items, open: start = false, empty }: { title: string; items: Item[]; open?: boolean; empty?: string }) {
  const [open, setOpen] = useState(start)
  return (
    <section>
      <h2><button type="button" className="group" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronRight size={15} strokeWidth={1.8} aria-hidden className={open ? 'rotate-90' : ''} />{title}<small>{items.length > 1 ? num(items.length, 6) : ''}</small></button></h2>
      {open && (items.length ? <LongList items={items} /> : <p className="note px-4 pb-3">{empty}</p>)}
    </section>
  )
}

const FIELDS = [['size', 'By size'], ['name', 'By name'], ['bright', 'By brightness'], ['near', 'By closest approach to the Sun']] as const
type Sort = (typeof FIELDS)[number][0]

export function Browser() {
  const c = useCatalogue()
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<Sort>('size')

  const planets = useMemo(() => [...pick('planet'), ...pick('dwarf')].map((b): Item => {
    const known = CORE_BODIES.filter((m) => m.parent === b.id)
    const minor = (c?.moons ?? []).filter((m) => m.parent === b.id && !known.some((k) => k.id === m.id))
    return { id: b.id, name: b.name, color: b.look.color, children: [...known.sort((x, y) => y.radii[0] - x.radii[0]).map((m) => ({ id: m.id, name: m.name, color: m.look.color })), ...minor.map((m) => ({ id: m.id, name: m.name, color: '#6f6b66' }))] }
  }), [c])

  const small = useMemo(() => {
    const by: Record<Sort, (a: SmallRow, b: SmallRow) => number> = {
      name: (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }), size: (a, b) => smallDiameter(b).km - smallDiameter(a).km,
      bright: (a, b) => (a.H ?? 99) - (b.H ?? 99), near: (a, b) => a.elements.q - b.elements.q,
    }
    const list = (kind: string, color: string) => (c?.small ?? []).filter((r) => r.kind === kind).sort(by[kind === 'comet' && sort === 'size' ? 'near' : sort]).map((r): Item => ({ id: r.id, name: r.name, color, size: kind === 'comet' ? undefined : `${num(smallDiameter(r).km, 2)} km` }))
    return { dwarf: list('dwarf', '#d6cbbd'), asteroid: list('asteroid', '#a3927b'), comet: list('comet', '#8fc4d4') }
  }, [c, sort])

  const missions = useMemo(() => [...MISSIONS].sort((a, b) => b.launched.localeCompare(a.launched)).map((m): Item => ({ id: m.probe ?? `mission:${m.id}`, name: m.name, size: m.launched.slice(0, 4), color: '#9cc7da' })), [])

  const sun = CORE_BODIES[0]
  const groups: { title: string; items: Item[]; open?: boolean }[] = [
    { title: 'Sun and planets', open: true, items: [{ id: 'sun', name: 'Sun', color: sun.look.color }, ...planets.filter((p) => p.id !== 'pluto')] },
    { title: 'Dwarf planets', open: true, items: [...planets.filter((p) => p.id === 'pluto'), ...small.dwarf] },
    { title: 'Asteroids and distant worlds', items: small.asteroid }, { title: 'Comets', items: small.comet }, { title: 'Missions', items: missions },
  ]
  const q = plain(filter.trim())
  const match = (i: Item): Item[] => [...(plain(i.name).includes(q) ? [{ ...i, children: undefined }] : []), ...(i.children ?? []).flatMap(match)]
  return (
    <div className="browser">
      <div className="browser-tools">
        <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name" aria-label="Filter objects by name" />
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Order asteroids and comets by">{FIELDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </div>
      <nav className="scroll" aria-label="Objects">
        {q ? groups.map((g) => { const items = g.items.flatMap(match); return items.length > 0 && <Group key={g.title + q} title={g.title} items={items} open /> })
          : groups.map((g) => <Group key={g.title} title={g.title} items={g.items} open={g.open} empty={c ? 'This list could not be loaded. Reload the page to try again.' : 'Loading…'} />)}
        {q && !groups.some((g) => g.items.flatMap(match).length) && <p className="note p-4">Nothing here is called “{filter}”.</p>}
      </nav>
    </div>
  )
}
