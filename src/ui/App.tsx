import { useEffect, useRef } from 'react'
import { Engine } from '../engine/engine.ts'
import { useStore } from '../state/store.ts'
import { setEngine } from './engineRef.ts'

export function App() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    const el = document.createElement('div')
    el.className = 'stage'
    host.current!.append(el)
    const e = new Engine(el)
    e.init().then(() => { if (live) setEngine(e); else e.dispose() }, (err: unknown) => {
      if (live) useStore.setState({ failure: err instanceof Error && err.message === 'no-3d' ? 'This browser has no WebGPU or WebGL 2, which the 3D view needs.' : 'The 3D view could not start.' })
      console.error(err)
    })
    return () => { live = false; setEngine(null); if (e.renderer) e.dispose(); el.remove() }
  }, [])
  return <div ref={host} className="fixed inset-0" />
}
