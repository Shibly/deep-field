import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ScaleMode } from '../engine/scale.ts'
import type { SkyEvent } from '../ephemeris/events.ts'

export type Mode = 'solar' | 'sky' | 'deep'
export type LeftTab = 'objects' | 'events'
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
  constellations: boolean
  constellationNames: boolean
  starNames: boolean
  deepSkyNames: boolean
  atmospheres: boolean
  clouds: boolean
  rings: boolean
  stars: boolean
  milkyWay: boolean
  grid: boolean
  ecliptic: boolean
  equator: boolean
  axes: boolean
  nightFill: boolean
  shadows: boolean
  bloom: boolean
  lensEffects: boolean
  solarActivity: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  planetNames: true, moonNames: true, smallNames: false, planetOrbits: true, moonOrbits: true, smallOrbits: false, smallBodies: true, placeNames: true, distances: false, orbitDetails: false,
  constellations: false, constellationNames: false, starNames: false, deepSkyNames: false, atmospheres: true, clouds: true, rings: true, stars: true, milkyWay: true,
  grid: false, ecliptic: false, equator: false, axes: false, nightFill: false, shadows: true, bloom: true, lensEffects: true, solarActivity: true,
}

/** Special ways of looking at one body. They reset on reload. */
export interface Lenses { heat: boolean; bare: boolean; storm: boolean }

export interface AppState {
  mode: Mode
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
  /** Tier in use, which differs from `quality` only on automatic. */
  activeQuality: Quality
  settings: Settings
  lenses: Lenses
  /** Turns true once asteroids, comets, minor moons and spacecraft can be searched. */
  catalogueReady: boolean
  immersive: boolean
  leftOpen: boolean
  rightOpen: boolean
  leftWidth: number
  rightWidth: number
  dialog: 'search' | 'settings' | 'compare' | null
  leftTab: LeftTab
  /** Event on show, with its caption and lines of sight. */
  event: SkyEvent | null
  /** Two bodies being measured. The second is empty while it is being chosen. */
  measure: { a: string; b: string | null } | null
  compare: string[]
  renderer: 'WebGPU' | 'WebGL 2' | null
  ready: boolean
  failure: string | null
  set: (patch: Partial<AppState>) => void
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      mode: 'solar', selected: null, focus: 'sun', flying: false, nowMs: Date.now(), playing: true, rate: 1, scale: 'cinematic',
      quality: 'auto', activeQuality: 'high', settings: DEFAULT_SETTINGS, lenses: { heat: false, bare: false, storm: false }, catalogueReady: false, immersive: false, leftOpen: true, rightOpen: true, leftWidth: 272, rightWidth: 372,
      dialog: null, leftTab: 'objects', event: null, measure: null, compare: ['earth', 'mars', 'venus', 'jupiter'], renderer: null, ready: false, failure: null,
      set: (patch) => set(patch),
      setSetting: (key, value) => set((s) => ({ settings: { ...s.settings, [key]: value } })),
    }),
    {
      name: 'meridian',
      version: 1,
      partialize: (s) => ({ settings: s.settings, scale: s.scale, quality: s.quality, leftOpen: s.leftOpen, rightOpen: s.rightOpen, leftWidth: s.leftWidth, rightWidth: s.rightWidth, compare: s.compare }),
      merge: (saved, now) => {
        const p = (saved ?? {}) as Partial<AppState>
        return { ...now, ...p, settings: { ...now.settings, ...p.settings } }
      },
    },
  ),
)
