import { type CSSProperties, useEffect, useRef } from 'react'
import { RotateCw } from 'lucide-react'
import { Engine } from '../engine/engine.ts'
import { type LeftTab, type Mode, usePick, useStore } from '../state/store.ts'
import { Browser } from './Browser.tsx'
import { CompareDialog } from './CompareDialog.tsx'
import { EventCard, EventsPanel } from './Events.tsx'
import { MeasureCard } from './MeasureCard.tsx'
import { setEngine } from './engineRef.ts'
import { engine } from './engineRef.ts'
import { InfoPanel } from './InfoPanel.tsx'
import { PHONE, Resizer, useMedia } from './parts.tsx'
import { SearchDialog } from './SearchDialog.tsx'
import { DeepBrowser, SkyBrowser } from './SkyBrowser.tsx'
import { SkyNotice } from './SkyNotice.tsx'
import { SourcesDialog } from './SourcesDialog.tsx'
import { SettingsDialog } from './SettingsDialog.tsx'
import { ModelDialog } from './ModelDialog.tsx'
import { TourCard, ToursPanel } from './Tours.tsx'
import { TimeBar } from './TimeBar.tsx'
import { Logo, TopBar } from './TopBar.tsx'
import { ViewControls } from './ViewControls.tsx'

/** Kept here because the panels are laid out before the engine is ready to be told. */
let inset = { x: 0, y: 0 }

function Stage() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    const el = document.createElement('div')
    el.className = 'stage'
    host.current!.append(el)
    const e = new Engine(el)
    e.init().then(() => { if (live) { setEngine(e); e.rig.inset = inset } else e.dispose() }, (err: unknown) => {
      if (live) useStore.setState({ failure: err instanceof Error && err.message === 'no-3d' ? 'This browser has neither WebGPU nor WebGL 2, and the 3D view needs one of them. A current version of Chrome, Edge, Firefox or Safari will work.' : 'The 3D view could not start. Closing other heavy tabs and reloading often helps.' })
      console.error(err)
    })
    return () => { live = false; setEngine(null); if (e.renderer) e.dispose(); el.remove() }
  }, [])
  return <div ref={host} className="fixed inset-0" />
}

/** Keeps the subject centred in the space the panels leave free. */
function useInset(left: number, right: number, top: number, bottom: number) {
  useEffect(() => { inset = { x: (right - left) / 2, y: (bottom - top) / 2 }; const e = engine(); if (e) e.rig.inset = inset }, [left, right, top, bottom])
}

const LISTS: Record<Mode, string> = { solar: 'Objects', sky: 'In the sky', deep: 'Destinations' }

export function App() {
  const { immersive, leftOpen, rightOpen, leftWidth, rightWidth, selected, dialog, failure, ready, leftTab, set, mode, veil } = usePick('immersive', 'leftOpen', 'rightOpen', 'leftWidth', 'rightWidth', 'selected', 'dialog', 'failure', 'ready', 'leftTab', 'set', 'mode', 'veil')
  const phone = useMedia(PHONE)
  const touring = useStore((s) => s.tour !== null)
  const narrow = useMedia('(max-width: 1100px)')
  const right = rightOpen && selected !== null && !immersive
  // On small screens only one panel fits beside the scene.
  const left = leftOpen && !immersive && !(narrow && right)
  // A phone opens on the scene, not on a list.
  useEffect(() => { if (matchMedia(PHONE).matches) useStore.setState({ leftOpen: false }) }, [])
  useInset(!phone && left ? leftWidth : !phone && touring ? Math.min(400, innerWidth * 0.3) : 0, !phone && right ? rightWidth : 0, immersive ? 0 : 52, immersive ? 0 : phone && (left || right) ? innerHeight * 0.52 : phone && touring ? 330 : mode === 'deep' ? 0 : 90)
  const tab = mode === 'deep' && leftTab === 'events' ? 'objects' : leftTab
  const tabs: [LeftTab, string][] = mode === 'deep' ? [['objects', LISTS.deep], ['tours', 'Tours']] : [['objects', LISTS[mode]], ['events', 'Events'], ['tours', 'Tours']]

  if (failure) return (
    <main className="failure" role="alert"><Logo /><h1>The view stopped</h1><p>{failure}</p><button type="button" className="button primary" onClick={() => location.reload()}><RotateCw size={16} aria-hidden />Reload</button></main>
  )
  return (
    <div className="app" data-immersive={immersive} data-mode={mode} data-touring={touring} style={{ '--left': `${left ? leftWidth : 0}px`, '--right': `${right ? rightWidth : 0}px` } as CSSProperties}>
      <Stage />
      <div className="veil" data-on={veil} aria-hidden />
      <div className="loading" data-done={ready} role="status" aria-live="polite">{!ready && <><Logo /><span>Working out where everything is</span></>}</div>
      {!immersive && (
        <>
          <TopBar />
          {left && <aside className="panel panel-left" aria-label={tab === 'events' ? 'Events' : tab === 'tours' ? 'Tours' : LISTS[mode]} style={{ width: phone ? undefined : leftWidth }}>
            <div className="tabs" role="tablist" aria-label="Lists" onKeyDown={(e) => {
              const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
              if (!step) return
              e.preventDefault(); e.stopPropagation()
              const i = (tabs.findIndex(([id]) => id === tab) + step + tabs.length) % tabs.length
              set({ leftTab: tabs[i][0] }); (e.currentTarget.children[i] as HTMLElement).focus()
            }}>{tabs.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => set({ leftTab: id })}>{name}</button>)}</div>
            {tab === 'events' ? <EventsPanel /> : tab === 'tours' ? <ToursPanel /> : mode === 'sky' ? <SkyBrowser /> : mode === 'deep' ? <DeepBrowser /> : <Browser />}
            {!phone && <Resizer side="left" width={leftWidth} min={220} max={420} onChange={(leftWidth) => set({ leftWidth })} />}</aside>}
          {right && <aside className="panel panel-right" aria-label="Details" style={{ width: phone ? undefined : rightWidth }}><InfoPanel />{!phone && <Resizer side="right" width={rightWidth} min={300} max={560} onChange={(rightWidth) => set({ rightWidth })} />}</aside>}
          {!touring && <div className="cards"><SkyNotice /><EventCard /><MeasureCard /></div>}
          <TourCard />
          <ViewControls />
          {mode !== 'deep' && <TimeBar />}
        </>
      )}
      {immersive && <button type="button" className="leave-immersive" onClick={() => set({ immersive: false })}>Show the interface</button>}
      {dialog === 'search' && <SearchDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'compare' && <CompareDialog />}
      {dialog === 'model' && <ModelDialog />}
      {dialog === 'sources' && <SourcesDialog />}
    </div>
  )
}
