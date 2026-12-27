import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { preferences } from '../data/vault.ts'
import { useShallow } from 'zustand/react/shallow'
import type { ScaleMode } from '../engine/scale.ts'
import type { ViewPose } from '../engine/camera.ts'
import type { Vec3 } from '../ephemeris/vec.ts'
import type { SkyEvent } from '../ephemeris/events.ts'

export type Mode = 'solar' | 'sky' | 'deep'
export type LeftTab = 'objects' | 'events' | 'tours'
/** Where the observer stands. Latitude and longitude in degrees, east positive. */
export interface Place { body: string; lat: number; lon: number; name: string; zone?: string }
/** What the sky view points at, for the compass and the readout. */
export interface AimReport { alt: number; az: number; fov: number; con: string; sunAlt: number }
export type Quality = 'low' | 'medium' | 'high' | 'ultra'

export interface Settings {
  planetNames: boolean
  moonNames: boolean
  smallNames: boolean
  planetOrbits: boolean
  moonOrbits: boolean
  smallOrbits: boolean
  /** Points for thousands of asteroids and comets. */
  smallBodies: boolean
  placeNames: boolean
  distances: boolean
  /** Closest and farthest points, nodes and tilt of the selected orbit. */
  orbitDetails: boolean
  /** Planetarium layers. */
  daylight: boolean
  ground: boolean
  constellations: boolean
  constellationNames: boolean
  starNames: boolean
  deepSky: boolean
  deepSkyNames: boolean
  /** The best known of them at a size that can be seen, however small they are in truth. */
  enlarge: boolean
  gridHorizon: boolean
  gridEquator: boolean
  gridEcliptic: boolean
  /** Distance rings around the Sun in deep space. */
  rings3d: boolean
  /** Constellation figures behind the Solar System. */
  figures: boolean
  atmospheres: boolean
  clouds: boolean
  rings: boolean
  stars: boolean
  milkyWay: boolean
  ecliptic: boolean
  equator: boolean
  axes: boolean
  nightFill: boolean
  shadows: boolean
  bloom: boolean
  lensEffects: boolean
  solarActivity: boolean
  /** Light brighter than white, on screens that can show it. */
  hdr: boolean
  /** Photographs in place of drawn glows, and every galaxy of a redshift survey. */
  photos: boolean
  galaxies: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  planetNames: true, moonNames: true, smallNames: false, planetOrbits: true, moonOrbits: true, smallOrbits: false, smallBodies: true, placeNames: true, distances: false, orbitDetails: false,
  daylight: false, ground: true, constellations: true, constellationNames: true, starNames: true, deepSky: true, deepSkyNames: true, enlarge: true, gridHorizon: false, gridEquator: false, gridEcliptic: false, rings3d: true, figures: false, atmospheres: true, clouds: true, rings: true, stars: true, milkyWay: true,
  ecliptic: false, equator: false, axes: false, nightFill: false, shadows: true, bloom: true, lensEffects: true, solarActivity: true, hdr: true, photos: true, galaxies: true,
}

/** Special ways of looking at one body. They reset on reload. */
export interface Lenses { heat: boolean; bare: boolean; storm: boolean }

/** A viewpoint to come back to: place, direction, moment and scale. */
export interface SavedView {
  id: string
  name: string
  thumb: string
  ms: number
  mode: Mode
  scale: ScaleMode
  selected: string | null
  place: Place
  camera: CameraRecord
}
export type CameraRecord =
  | { kind: 'orbit'; pose: ViewPose }
  | { kind: 'fly'; target: string; offset: Vec3; yaw: number; pitch: number; fov: number }
  | { kind: 'sky'; az: number; alt: number; fov: number; tracked: string | null }
  | { kind: 'deep'; target: Vec3; tracked: string; yaw: number; pitch: number; distance: number }

/** What a tour changed, so leaving it puts everything back. */
/** Colours of the interface. Automatic follows the device. */
export type Theme = 'dark' | 'light' | 'auto'
export interface BeforeTour { layers: Partial<Settings>; scale: ScaleMode; leftOpen: boolean; rightOpen: boolean; ms: number; rate: number; playing: boolean; place: Place }

export interface AppState {
  mode: Mode
  /** A mode change is under way. */
  travelling: boolean
  /** The scene is covered for a moment while one view replaces another. */
  veil: boolean
  place: Place
  /** The place the user chose, kept while an event is watched from somewhere else. */
  homePlace: Place
  aim: AimReport | null
  /** Parsecs from the Sun in deep space. */
  fromSun: number
  /** Object whose panel is open and that carries the reticle. */
  selected: string | null
  /** Body the camera orbits. */
  focus: string
  flying: boolean
  /** Mirror of the engine clock, refreshed several times a second for the interface. */
  nowMs: number
  playing: boolean
  rate: number
  scale: ScaleMode
  quality: Quality | 'auto'
  theme: Theme
  /** Tier in use, which differs from `quality` only on automatic. */
  activeQuality: Quality
  /** The screen and browser can show light brighter than white. */
  hdrReady: boolean
  settings: Settings
  lenses: Lenses
  /** Turns true once asteroids, comets, minor moons and spacecraft can be searched. */
  catalogueReady: boolean
  immersive: boolean
  leftOpen: boolean
  rightOpen: boolean
  leftWidth: number
  rightWidth: number
  dialog: 'search' | 'settings' | 'compare' | 'model' | 'sources' | null
  leftTab: LeftTab
  /** Event on show, with its caption and lines of sight. */
  event: SkyEvent | null
  /** Two bodies being measured. The second is empty while it is being chosen. */
  measure: { a: string; b: string | null } | null
  tour: { id: string; step: number; playing: boolean } | null
  before: BeforeTour | null
  views: SavedView[]
  compare: string[]
  renderer: 'WebGPU' | 'WebGL 2' | null
  ready: boolean
  failure: string | null
  /** A short message about something that did not work. */
  notice: string | null
  set: (patch: Partial<AppState>) => void
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

const GREENWICH: Place = { body: 'earth', lat: 51.48, lon: 0, name: 'Greenwich', zone: 'Europe/London' }

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      mode: 'solar', travelling: false, veil: false, place: GREENWICH, homePlace: GREENWICH, aim: null, fromSun: 0, selected: null, focus: 'sun', flying: false, nowMs: Date.now(), playing: true, rate: 1, scale: 'cinematic',
      quality: 'auto', theme: 'dark', activeQuality: 'high', hdrReady: false, settings: DEFAULT_SETTINGS, lenses: { heat: false, bare: false, storm: false }, catalogueReady: false, immersive: false, leftOpen: true, rightOpen: true, leftWidth: 272, rightWidth: 372,
      dialog: null, leftTab: 'objects', event: null, measure: null, tour: null, before: null, views: [], compare: ['earth', 'mars', 'venus', 'jupiter'], renderer: null, ready: false, failure: null, notice: null,
      set: (patch) => set(patch),
      setSetting: (key, value) => set((s) => ({ settings: { ...s.settings, [key]: value } })),
    }),
    {
      // The app's first name. Changing it would lose everyone's saved settings.
      name: 'meridian',
      version: 2,
      // Version 2 opens the planetarium on a dark sky, so there is something to see at any hour.
      migrate: (saved, from) => { const p = saved as Partial<AppState>; return from < 2 && p?.settings ? { ...p, settings: { ...p.settings, daylight: false } } : p },
      storage: preferences(),
      // The page waits for the saved values, so nothing starts in the wrong state. See main.tsx.
      skipHydration: true,
      partialize: (s) => ({ settings: { ...s.settings, ...s.before?.layers }, scale: s.before?.scale ?? s.scale, quality: s.quality, theme: s.theme, leftOpen: s.before?.leftOpen ?? s.leftOpen, rightOpen: s.before?.rightOpen ?? s.rightOpen, views: s.views, leftWidth: s.leftWidth, rightWidth: s.rightWidth, compare: s.compare, homePlace: s.homePlace }),
      merge: (saved, now) => {
        const p = (saved ?? {}) as Partial<AppState>
        return { ...now, ...p, place: p.homePlace ?? now.place, settings: { ...now.settings, ...p.settings } }
      },
    },
  ),
)

/** Reads only the named parts, so a component is not redrawn by every tick of the clock. */
export const usePick = <K extends keyof AppState>(...keys: K[]) => useStore(useShallow((s) => Object.fromEntries(keys.map((k) => [k, s[k]])) as Pick<AppState, K>))
