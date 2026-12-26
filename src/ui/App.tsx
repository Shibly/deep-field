import { type CSSProperties, useEffect, useRef } from 'react'
import { RotateCw } from 'lucide-react'
import { Engine } from '../engine/engine.ts'
import { type LeftTab, useStore } from '../state/store.ts'
import { Browser } from './Browser.tsx'
import { CompareDialog } from './CompareDialog.tsx'
import { EventCard, EventsPanel } from './Events.tsx'
import { MeasureCard } from './MeasureCard.tsx'
import { setEngine } from './engineRef.ts'
import { engine } from './engineRef.ts'
import { InfoPanel } from './InfoPanel.tsx'
import { PHONE, Resizer, useMedia } from './parts.tsx'
import { SearchDialog } from './SearchDialog.tsx'
import { SettingsDialog } from './SettingsDialog.tsx'
import { TimeBar } from './TimeBar.tsx'
import { Logo, TopBar } from './TopBar.tsx'
import { ViewControls } from './ViewControls.tsx'

function Stage() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    const el = document.createElement('div')
    el.className = 'stage'
    host.current!.append(el)
    const e = new Engine(el)
    e.init().then(() => { if (live) setEngine(e); else e.dispose() }, (err: unknown) => {
      if (live) useStore.setState({ failure: err instanceof Error && err.message === 'no-3d' ? 'This browser has neither WebGPU nor WebGL 2, and the 3D view needs one of them. A current version of Chrome, Edge, Firefox or Safari will work.' : 'The 3D view could not start. Closing other heavy tabs and reloading often helps.' })
      console.error(err)
    })
    return () => { live = false; setEngine(null); if (e.renderer) e.dispose(); el.remove() }
  }, [])
  return <div ref={host} className="fixed inset-0" />
}

/** Keeps the subject centred in the space the panels leave free. */
function useInset(left: number, right: number, top: number, bottom: number) {
  const ready = useStore((s) => s.renderer)
  useEffect(() => { const e = engine(); if (e) e.rig.inset = { x: (right - left) / 2, y: (bottom - top) / 2 } }, [left, right, top, bottom, ready])
}

const TABS: [LeftTab, string][] = [['objects', 'Objects'], ['events', 'Events']]

export function App() {
  const { immersive, leftOpen, rightOpen, leftWidth, rightWidth, selected, dialog, failure, ready, leftTab, set } = useStore()
  const phone = useMedia(PHONE)
  const narrow = useMedia('(max-width: 1100px)')
  const right = rightOpen && selected !== null && !immersive
  // On small screens only one panel fits beside the scene.
  const left = leftOpen && !immersive && !(narrow && right)
  // A phone opens on the scene, not on a list.
  useEffect(() => { if (matchMedia(PHONE).matches) useStore.setState({ leftOpen: false }) }, [])
  useInset(!phone && left ? leftWidth : 0, !phone && right ? rightWidth : 0, immersive ? 0 : 52, immersive ? 0 : phone && (left || right) ? innerHeight * 0.52 : 90)

  if (failure) return (
    <main className="failure" role="alert"><Logo /><h1>The view stopped</h1><p>{failure}</p><button type="button" className="button primary" onClick={() => location.reload()}><RotateCw size={16} aria-hidden />Reload</button></main>
  )
  return (
    <div className="app" data-immersive={immersive} style={{ '--left': `${left ? leftWidth : 0}px`, '--right': `${right ? rightWidth : 0}px` } as CSSProperties}>
      <Stage />
      <div className="loading" data-done={ready} role="status" aria-live="polite">{!ready && <><Logo /><span>Working out where everything is</span></>}</div>
      {!immersive && (
        <>
          <TopBar />
          {left && <aside className="panel panel-left" aria-label={leftTab === 'events' ? 'Events' : 'Objects'} style={{ width: phone ? undefined : leftWidth }}>
            <div className="tabs" role="tablist">{TABS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={leftTab === id} onClick={() => set({ leftTab: id })}>{name}</button>)}</div>
            {leftTab === 'events' ? <EventsPanel /> : <Browser />}
            {!phone && <Resizer side="left" width={leftWidth} min={220} max={420} onChange={(leftWidth) => set({ leftWidth })} />}</aside>}
          {right && <aside className="panel panel-right" aria-label="Details" style={{ width: phone ? undefined : rightWidth }}><InfoPanel />{!phone && <Resizer side="right" width={rightWidth} min={300} max={560} onChange={(rightWidth) => set({ rightWidth })} />}</aside>}
          <div className="cards"><EventCard /><MeasureCard /></div>
          <ViewControls />
          <TimeBar />
        </>
      )}
      {immersive && <button type="button" className="leave-immersive" onClick={() => set({ immersive: false })}>Show the interface</button>}
      {dialog === 'search' && <SearchDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'compare' && <CompareDialog />}
    </div>
  )
}
