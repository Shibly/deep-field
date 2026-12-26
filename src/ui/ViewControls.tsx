import { Globe2, House, Layers, Maximize2, Minus, Navigation, Plus } from 'lucide-react'
import type { ScaleMode } from '../engine/scale.ts'
import { useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { IconButton, Popover, Switch } from './parts.tsx'
import { LAYERS } from './SettingsDialog.tsx'

export const SCALE_TEXT: Record<ScaleMode, { name: string; short: string; about: string }> = {
  cinematic: { name: 'Cinematic', short: 'Not to scale', about: 'Planets are drawn far too large and the gaps between them are squeezed, small worlds most of all, so everything fits one view. Directions, tilts and light stay true.' },
  exploration: { name: 'Exploration', short: 'Not to scale', about: 'A milder version. Distances feel longer and worlds smaller, but you can still find them.' },
  scientific: { name: 'True scale', short: 'True scale', about: 'Real sizes and real distances. Planets shrink to points in the dark, which is what the Solar System is actually like.' },
}

export function ViewControls() {
  const { flying, scale, immersive, settings, setSetting, set } = useStore()
  return (
    <div className="view-controls">
      <Popover label="Scale" align="end" className="w-80" button={(p) => <button type="button" className="scale-button" {...p} title="Change the scale"><Globe2 size={16} strokeWidth={1.6} aria-hidden />{SCALE_TEXT[scale].short}</button>}>
        {() => (
          <fieldset className="scales">
            <legend className="sr-only">Scale</legend>
            {(Object.keys(SCALE_TEXT) as ScaleMode[]).map((m) => (
              <label key={m}><input type="radio" name="scale" checked={scale === m} onChange={() => set({ scale: m })} /><span><b>{SCALE_TEXT[m].name}</b>{SCALE_TEXT[m].about}</span></label>
            ))}
          </fieldset>
        )}
      </Popover>
      <div className="control-stack" role="group" aria-label="View">
        <IconButton icon={Plus} label="Zoom in" onClick={() => { const e = engine(); e?.rig.zoom(0.5, e.world) }} />
        <IconButton icon={Minus} label="Zoom out" onClick={() => { const e = engine(); e?.rig.zoom(-0.5, e.world) }} />
        <IconButton icon={House} label="Whole Solar System (Home)" onClick={() => engine()?.overview()} />
        <IconButton icon={Navigation} label={flying ? 'Stop free flight (F)' : 'Fly freely (F)'} active={flying} onClick={() => engine()?.setFlying(!flying)} />
        <Popover label="Layers" align="end" className="layers" button={(p) => <button type="button" className="icon-button" aria-label="Layers" title="Layers" {...p}><Layers size={18} strokeWidth={1.6} aria-hidden /></button>}>
          {() => LAYERS.slice(0, 4).map((g) => <fieldset key={g.title}><legend>{g.title}</legend>{g.items.map(([k, l]) => <Switch key={k} label={l} checked={settings[k]} onChange={(v) => setSetting(k, v)} />)}</fieldset>)}
        </Popover>
        <IconButton icon={Maximize2} label="Hide the interface (H)" active={immersive} onClick={() => set({ immersive: true })} />
      </div>
    </div>
  )
}
