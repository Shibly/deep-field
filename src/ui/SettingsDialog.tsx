import type { Settings } from '../state/store.ts'
import { DEFAULT_SETTINGS, type Quality, useStore } from '../state/store.ts'
import { CloseButton, Modal, Switch } from './parts.tsx'

export const LAYERS: { title: string; items: [keyof Settings, string][] }[] = [
  { title: 'Names', items: [['planetNames', 'Planets'], ['moonNames', 'Moons'], ['smallNames', 'Asteroids, comets and spacecraft'], ['placeNames', 'Craters, mountains and landing sites']] },
  { title: 'Orbits', items: [['planetOrbits', 'Planets'], ['moonOrbits', 'Moons'], ['smallOrbits', 'Asteroids and comets']] },
  { title: 'Objects', items: [['smallBodies', 'Asteroids and comets'], ['rings', 'Rings'], ['clouds', 'Clouds'], ['atmospheres', 'Atmospheres'], ['stars', 'Stars'], ['milkyWay', 'Milky Way']] },
  { title: 'Guides', items: [['orbitDetails', 'Closest point, nodes and tilt'], ['axes', 'Axes and direction of spin'], ['distances', 'Distances under names'], ['ecliptic', 'Plane of Earth’s orbit'], ['equator', 'Equator of the world in view']] },
  { title: 'Light', items: [['shadows', 'Shadows and eclipses'], ['nightFill', 'Light up night sides'], ['bloom', 'Glow around bright objects'], ['solarActivity', 'Flares and prominences on the Sun']] },
]
const QUALITY: [Quality | 'auto', string][] = [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]

export function SettingsDialog() {
  const { settings, setSetting, quality, activeQuality, renderer, set } = useStore()
  const close = () => set({ dialog: null })
  return (
    <Modal label="Settings" onClose={close} className="settings">
      <header><h2>Settings</h2><CloseButton onClick={close} /></header>
      <div className="scroll">
        <fieldset className="segmented">
          <legend>Picture quality</legend>
          <div>{QUALITY.map(([v, l]) => <label key={v}><input type="radio" name="quality" checked={quality === v} onChange={() => set({ quality: v })} /><span>{l}</span></label>)}</div>
          <p className="note">{quality === 'auto' ? `Using ${QUALITY.find(([v]) => v === activeQuality)![1].toLowerCase()} on this device. ` : ''}Resolution drops briefly if the picture stutters. Drawn with {renderer}.</p>
        </fieldset>
        <div className="layer-groups">
          {LAYERS.map((g) => <fieldset key={g.title}><legend>{g.title}</legend>{g.items.map(([k, l]) => <Switch key={k} label={l} checked={settings[k]} onChange={(v) => setSetting(k, v)} />)}</fieldset>)}
        </div>
        <button type="button" className="button" onClick={() => set({ settings: DEFAULT_SETTINGS, quality: 'auto' })}>Restore defaults</button>
      </div>
    </Modal>
  )
}
