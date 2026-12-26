import { useState } from 'react'
import { Bookmark, Trash2 } from 'lucide-react'
import { CORE_BODIES } from '../data/bodies.ts'
import { FEATURES } from '../data/features.ts'
import { compass } from '../ephemeris/observe.ts'
import { GALAXY_ID, deepName, skyData, starName } from '../data/skydata.ts'
import { type SavedView, usePick, useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { shortDate } from './format.ts'
import { IconButton, Popover } from './parts.tsx'

const MOST = 40

/** A first name for a view, taken from what it shows. */
function nameFor(v: Pick<SavedView, 'camera' | 'selected' | 'place'>): string {
  const sky = skyData(), c = v.camera
  const nameOf = (id: string): string | undefined => FEATURES.find((f) => f.id === id)?.name ?? CORE_BODIES.find((b) => b.id === id)?.name ?? engine()?.world.states.get(id)?.body.name
    ?? (id === GALAXY_ID ? 'Milky Way' : id.startsWith('con:') ? sky?.con.get(id.slice(4))?.name : undefined) ?? (sky?.star.has(id) ? starName(sky.star.get(id)!, sky.con) : sky?.deepById.has(id) ? deepName(sky.deepById.get(id)!) : undefined)
  if (c.kind === 'sky') return `${(c.tracked && nameOf(c.tracked)) || `Looking ${compass(c.az)}`} from ${v.place.name}`
  if (c.kind === 'deep') return c.tracked === 'sun' ? 'Around the Sun' : nameOf(c.tracked) ?? 'Deep space'
  const target = c.kind === 'fly' ? c.target : c.pose.target
  if (v.selected && v.selected.split('/')[0] === target) return nameOf(v.selected) ?? 'View'
  if (target === 'sun' && c.kind === 'orbit' && c.pose.distance > 30) return 'Solar System'
  return `${c.kind === 'fly' ? 'Near ' : ''}${nameOf(target) ?? 'View'}`
}

function List({ close }: { close: () => void }) {
  const { views, set } = usePick('views', 'set')
  const [busy, setBusy] = useState(false)
  const [gone, setGone] = useState<{ view: SavedView; at: number } | null>(null)
  const save = async () => {
    const e = engine()
    if (!e || busy) return
    setBusy(true)
    const r = await e.record()
    setBusy(false)
    useStore.setState((s) => ({ views: [{ id: crypto.randomUUID(), name: nameFor(r), ...r }, ...s.views].slice(0, MOST) }))
  }
  const rename = (id: string, name: string) => set({ views: views.map((v) => (v.id === id ? { ...v, name: name.trim() || v.name } : v)) })
  const remove = (v: SavedView) => { setGone({ view: v, at: views.indexOf(v) }); set({ views: views.filter((x) => x.id !== v.id) }) }
  return (
    <>
      <button type="button" className="button wide" disabled={busy || views.length >= MOST} onClick={() => void save()}>Save this view</button>
      {views.length >= MOST && <p className="note">Forty views is the limit. Delete one to save another.</p>}
      {gone && <p className="undo" role="status">Deleted {gone.view.name}.<button type="button" className="link" onClick={() => { set({ views: views.toSpliced(gone.at, 0, gone.view) }); setGone(null) }}>Undo</button></p>}
      {!views.length && !gone && <p className="note">Saved views keep the place, the direction, the date and the scale.</p>}
      <ul className="saved">
        {views.map((v) => (
          <li key={v.id}>
            <button type="button" className="go" aria-label={`Go to ${v.name}, ${shortDate(v.ms)}`} onClick={() => { close(); void engine()?.restore(v) }}><img src={v.thumb} alt="" width={96} height={60} /></button>
            <div><input aria-label="Name of this view" defaultValue={v.name} maxLength={60} onBlur={(e) => rename(v.id, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /><small>{shortDate(v.ms)}</small></div>
            <IconButton icon={Trash2} size={16} label={`Delete ${v.name}`} onClick={() => remove(v)} />
          </li>
        ))}
      </ul>
    </>
  )
}

export function SavedViews() {
  return (
    <Popover label="Saved views" align="end" className="w-80 saved-views" button={(p) => <button type="button" className="icon-button" aria-label="Saved views" title="Saved views" {...p}><Bookmark size={18} strokeWidth={1.6} aria-hidden /></button>}>
      {(close) => <List close={close} />}
    </Popover>
  )
}
