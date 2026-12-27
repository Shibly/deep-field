import type { ReactNode } from 'react'
import type { Settings } from '../state/store.ts'
import { DEFAULT_SETTINGS, type Quality, type Theme, usePick } from '../state/store.ts'
import { CloseButton, Modal, Switch } from './parts.tsx'

export const LAYERS: { title: string; mode?: 'sky' | 'deep'; items: [keyof Settings, string][] }[] = [
  { title: 'Names', items: [['planetNames', 'Planets'], ['moonNames', 'Moons'], ['smallNames', 'Asteroids, comets and spacecraft'], ['placeNames', 'Craters, mountains and landing sites']] },
  { title: 'Orbits', items: [['planetOrbits', 'Planets'], ['moonOrbits', 'Moons'], ['smallOrbits', 'Asteroids and comets']] },
  { title: 'Objects', items: [['smallBodies', 'Asteroids and comets'], ['rings', 'Rings'], ['clouds', 'Clouds'], ['atmospheres', 'Atmospheres'], ['stars', 'Stars'], ['milkyWay', 'Milky Way'], ['deepSky', 'Nebulae and galaxies'], ['figures', 'Constellations']] },
  { title: 'Guides', items: [['orbitDetails', 'Closest point, nodes and tilt'], ['axes', 'Axes and direction of spin'], ['distances', 'Distances under names'], ['ecliptic', 'Plane of Earth’s orbit'], ['equator', 'Equator of the world in view']] },
  { title: 'Light', items: [['shadows', 'Shadows and eclipses'], ['nightFill', 'Light up night sides'], ['bloom', 'Glow around bright objects'], ['hdr', 'HDR brightness'], ['lensEffects', 'Lens reflections of the Sun'], ['solarActivity', 'Flares and prominences on the Sun']] },
  { title: 'Planetarium', mode: 'sky', items: [['ground', 'Ground'], ['daylight', 'Daylight'], ['constellations', 'Constellation lines'], ['constellationNames', 'Constellation names'], ['starNames', 'Star names'], ['deepSky', 'Nebulae, clusters and galaxies'], ['enlarge', 'Best known ones larger than life'], ['photos', 'Full photographs of them'], ['deepSkyNames', 'Their names and outlines'], ['milkyWay', 'Milky Way']] },
  { title: 'Sky grids', mode: 'sky', items: [['gridHorizon', 'Height and compass bearing'], ['gridEquator', 'Right ascension and declination'], ['gridEcliptic', 'Yearly path of the Sun']] },
  { title: 'Deep space', mode: 'deep', items: [['rings3d', 'Distance rings'], ['starNames', 'Star names'], ['deepSky', 'Nebulae, clusters and galaxies'], ['enlarge', 'Best known ones larger than life'], ['photos', 'Full photographs of them'], ['deepSkyNames', 'Their names'], ['galaxies', '35,000 distant galaxies'], ['milkyWay', 'Milky Way backdrop']] },
]
const QUALITY: [Quality | 'auto', string][] = [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]

const THEMES: [Theme, string][] = [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Same as device']]

function Choice<T extends string>({ title, name, options, value, onChange, children }: { title: string; name: string; options: [T, string][]; value: T; onChange: (v: T) => void; children?: ReactNode }) {
  return (
    <fieldset className="segmented">
      <legend>{title}</legend>
      <div>{options.map(([v, l]) => <label key={v}><input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} /><span>{l}</span></label>)}</div>
      {children}
    </fieldset>
  )
}

export function SettingsDialog() {
  const { settings, setSetting, quality, activeQuality, renderer, hdrReady, theme, set } = usePick('settings', 'setSetting', 'quality', 'activeQuality', 'renderer', 'hdrReady', 'theme', 'set')
  const close = () => set({ dialog: null })
  return (
    <Modal label="Settings" onClose={close} className="settings">
      <header><h2>Settings</h2><CloseButton onClick={close} /></header>
      <div className="scroll">
        <Choice title="Theme" name="theme" options={THEMES} value={theme} onChange={(v) => set({ theme: v })} />
        <Choice title="Picture quality" name="quality" options={QUALITY} value={quality} onChange={(v) => set({ quality: v })}>
          <p className="note">{quality === 'auto' ? `Using ${QUALITY.find(([v]) => v === activeQuality)![1].toLowerCase()} on this device. ` : ''}Resolution drops briefly if the picture stutters. Drawn with {renderer}.</p>
        </Choice>
        <div className="layer-groups">
          {LAYERS.map((g) => <fieldset key={g.title}><legend>{g.title}</legend>{g.items.map(([k, l]) => <Switch key={k} label={l} hint={k === 'hdr' && !hdrReady ? 'Needs an HDR screen and WebGPU' : undefined} checked={settings[k]} onChange={(v) => setSetting(k, v)} />)}</fieldset>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="button" onClick={() => set({ settings: DEFAULT_SETTINGS, quality: 'auto', theme: 'dark' })}>Restore defaults</button>
          <button type="button" className="button" onClick={() => set({ dialog: 'sources' })}>Sources and accuracy</button>
        </div>
      </div>
    </Modal>
  )
}
