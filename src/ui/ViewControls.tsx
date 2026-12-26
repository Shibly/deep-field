import { Globe2, House, Layers, Maximize2, Minus, Navigation, Plus, Sun } from 'lucide-react'
import { lightYears } from '../data/describeSky.ts'
import type { ScaleMode } from '../engine/scale.ts'
import { usePick, useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { IconButton, Popover, Switch } from './parts.tsx'
import { Compass, PlaceButton } from './PlaceControl.tsx'
import { SavedViews } from './SavedViews.tsx'
import { LAYERS } from './SettingsDialog.tsx'

export const SCALE_TEXT: Record<ScaleMode, { name: string; short: string; about: string }> = {
  cinematic: { name: 'Cinematic', short: 'Not to scale', about: 'Planets are drawn far too large and the gaps between them are squeezed, small worlds most of all, so everything fits one view. Directions, tilts and light stay true.' },
  exploration: { name: 'Exploration', short: 'Not to scale', about: 'A milder version. Distances feel longer and worlds smaller, but you can still find them.' },
  scientific: { name: 'True scale', short: 'True scale', about: 'Real sizes and real distances. Planets shrink to points in the dark, which is what the Solar System is actually like.' },
}

function FromSun() {
  const pc = useStore((s) => s.fromSun)
  return <p className="scale-button" role="status"><Sun size={16} strokeWidth={1.6} aria-hidden />{lightYears(pc)} from the Sun</p>
}

export function ViewControls() {
  const { flying, scale, immersive, settings, setSetting, set, mode } = usePick('flying', 'scale', 'immersive', 'settings', 'setSetting', 'set', 'mode')
  return (
    <section className="view-controls" aria-label="View controls">
 {mode === 'sky' && <><Compass /><PlaceButton /></>}
      {mode === 'deep' && <FromSun />}
      {mode === 'solar' && <Popover label="Scale" align="end" className="w-80" button={(p) => <button type="button" className="scale-button" {...p} title="Change the scale"><Globe2 size={16} strokeWidth={1.6} aria-hidden />{SCALE_TEXT[scale].short}</button>}>
        {() => (
          <fieldset className="scales">
            <legend className="sr-only">Scale</legend>
            {(Object.keys(SCALE_TEXT) as ScaleMode[]).map((m) => (
              <label key={m}><input type="radio" name="scale" checked={scale === m} onChange={() => set({ scale: m })} /><span><b>{SCALE_TEXT[m].name}</b>{SCALE_TEXT[m].about}</span></label>
            ))}
          </fieldset>
        )}
      </Popover>}
      <div className="control-stack" role="group" aria-label="View">
        <IconButton icon={Plus} label="Zoom in" onClick={() => engine()?.zoom(0.5)} />
        <IconButton icon={Minus} label="Zoom out" onClick={() => engine()?.zoom(-0.5)} />
        <IconButton icon={House} label={{ solar: 'Whole Solar System (Home)', sky: 'Face the middle of the sky (Home)', deep: 'Back to the Sun (Home)' }[mode]} onClick={() => engine()?.overview()} />
        {mode === 'solar' && <IconButton icon={Navigation} label={flying ? 'Stop free flight (F)' : 'Fly freely (F)'} active={flying} onClick={() => engine()?.setFlying(!flying)} />}
        <Popover label="Layers" align="end" className="layers" button={(p) => <button type="button" className="icon-button" aria-label="Layers" title="Layers" {...p}><Layers size={18} strokeWidth={1.6} aria-hidden /></button>}>
          {() => (mode === 'solar' ? LAYERS.slice(0, 4) : LAYERS.filter((g) => g.mode === mode)).map((g) => <fieldset key={g.title}><legend>{g.title}</legend>{g.items.map(([k, l]) => <Switch key={k} label={l} checked={settings[k]} onChange={(v) => setSetting(k, v)} />)}</fieldset>)}
        </Popover>
        <SavedViews />
        <IconButton icon={Maximize2} label="Hide the interface (H)" active={immersive} onClick={() => set({ immersive: true })} />
      </div>
    </section>
  )
}
