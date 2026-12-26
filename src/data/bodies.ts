import { ROTATION } from '../ephemeris/rotation.ts'
import { SATELLITES } from '../ephemeris/system.ts'
import { PLANET_ERROR_ARCMIN } from './accuracy.ts'
import type { Body, Look, Spin } from './types.ts'

const radii = (id: string, fallback?: number): [number, number, number] => {
  const r = ROTATION[id]?.radii
  if (r) return r as [number, number, number]
  if (!fallback) throw new Error(`No radius for ${id}`)
  return [fallback, fallback, fallback]
}

/*
 * Atmosphere optical depths. Earth: standard clear-sky Rayleigh depths near 680, 550 and 440 nm and a
 * light aerosol load. Mars: visible dust depth near 0.5, scaled down to a clear season. Venus and Titan:
 * their real haze is opaque, so these describe the visible upper haze only. Pluto: New Horizons haze.
 */
const EARTH_AIR = { height: 0.0157, rayleigh: [0.046, 0.108, 0.265], mie: [0.02, 0.02, 0.02], g: 0.76, hr: 0.00126, hm: 0.00019 } satisfies Look['atmosphere']
const MARS_AIR = { height: 0.018, rayleigh: [0.001, 0.002, 0.004], mie: [0.1, 0.1, 0.1], tint: [1, 0.76, 0.52], g: 0.7, hr: 0.0032, hm: 0.0032 } satisfies Look['atmosphere']
const VENUS_AIR = { height: 0.016, rayleigh: [0.02, 0.025, 0.03], mie: [0.3, 0.3, 0.3], tint: [1, 0.93, 0.74], boost: 1.3, g: 0.6, hr: 0.0012, hm: 0.0024 } satisfies Look['atmosphere']
const TITAN_AIR = { height: 0.14, rayleigh: [0.004, 0.008, 0.02], mie: [2.6, 2.9, 3.4], tint: [1, 0.6, 0.2], boost: 2.6, g: 0.35, hr: 0.016, hm: 0.016 } satisfies Look['atmosphere']
const GAS_AIR = (mie: [number, number, number]) => ({ height: 0.009, rayleigh: [0.01, 0.02, 0.04] as [number, number, number], mie, g: 0.4, hr: 0.0012, hm: 0.0012 })
const PLUTO_AIR = { height: 0.12, rayleigh: [0.002, 0.004, 0.009], mie: [0.004, 0.006, 0.01], g: 0.75, hr: 0.04, hm: 0.04 } satisfies Look['atmosphere']

const planet = (id: string, name: string, look: Look, discovered?: Body['discovered']): Body => ({
  id, name, kind: 'planet', motion: { kind: 'planet' }, radii: radii(id), gm: ROTATION[id].gm, look,
  spin: { kind: id === 'earth' ? 'earth' : 'iau' }, discovered, errorDeg: PLANET_ERROR_ARCMIN[id][0] / 60,
})

const MOON_LOOKS: Record<string, { name?: string; look: Look }> = {
  phobos: { look: { color: '#8f8377', style: 'rock', texture: 'phobos', gain: 1.0 } },
  deimos: { look: { color: '#a3968a', style: 'rock', texture: 'deimos', gain: 0.9 } },
  io: { look: { color: '#e3c65b', style: 'rock', texture: 'io', gain: 1.0 } },
  europa: { look: { color: '#d8c7a8', style: 'rock', texture: 'europa', gain: 0.95 } },
  ganymede: { look: { color: '#a39a8c', style: 'rock', texture: 'ganymede', gain: 0.9 } },
  callisto: { look: { color: '#7d7063', style: 'rock', texture: 'callisto', gain: 2.2 } },
  titan: { look: { color: '#e0a94a', style: 'rock', texture: 'titan', gain: 0.75, atmosphere: TITAN_AIR } },
  mimas: { look: { color: '#c9c7c2', style: 'rock', texture: 'mimas', gain: 0.6 } },
  enceladus: { look: { color: '#eef4f7', style: 'rock', texture: 'enceladus', gain: 2.2 } },
  tethys: { look: { color: '#d9d6cf', style: 'rock', texture: 'tethys', gain: 1.35 } },
  dione: { look: { color: '#cfccc5', style: 'rock', texture: 'dione', gain: 1.25 } },
  rhea: { look: { color: '#c6c1b8', style: 'rock', texture: 'rhea', gain: 1.25 } },
  iapetus: { look: { color: '#a8967c', style: 'rock', texture: 'iapetus', gain: 0.95 } },
  miranda: { look: { color: '#bfc0c2', style: 'rock', texture: 'miranda', gain: 1 } },
  ariel: { look: { color: '#c9c3bb', style: 'rock', texture: 'ariel', gain: 1 } },
  umbriel: { look: { color: '#83817e', style: 'rock', texture: 'umbriel', gain: 0.75 } },
  titania: { look: { color: '#b9aea4', style: 'rock', texture: 'titania', gain: 0.9 } },
  oberon: { look: { color: '#a59a91', style: 'rock', texture: 'oberon', gain: 0.8 } },
  triton: { look: { color: '#d9c8be', style: 'rock', texture: 'triton', gain: 0.85, atmosphere: { ...PLUTO_AIR, height: 0.03, hr: 0.01, hm: 0.01 } } },
  charon: { look: { color: '#a8a29b', style: 'rock', texture: 'charon', gain: 1.15 } },
}
const TITLE: Record<string, string> = {}
const PARENT: Record<string, string> = { 4: 'mars', 5: 'jupiter', 6: 'saturn', 7: 'uranus', 8: 'neptune', 9: 'pluto' }
/** IAU rotation elements exist but do not describe these: Hyperion tumbles, and the outer irregulars are unlocked. */
const TUMBLING: Record<string, Spin> = {
  hyperion: { kind: 'period', hours: 13 * 24 },
  nereid: { kind: 'period', hours: 11.52 },
  himalia: { kind: 'period', hours: 7.782 },
  phoebe: { kind: 'iau' },
  nix: { kind: 'period', hours: 43.9 }, hydra: { kind: 'period', hours: 10.3 },
  kerberos: { kind: 'period', hours: 127.7 }, styx: { kind: 'period', hours: 77.8 },
}
/** Mean radii in km from JPL's satellite tables for moons the PCK kernel omits. */
const FALLBACK_RADIUS: Record<string, number> = { himalia: 69.8, nix: 19.3, hydra: 17.6, kerberos: 6, styx: 5.2, nereid: 170 }

/** JPL's masses for these two are zero or an old upper bound, so none is shown. */
const UNWEIGHED = new Set(['kerberos', 'styx'])

const moons: Body[] = Object.entries(SATELLITES).map(([id, s]) => {
  const m = MOON_LOOKS[id]
  return {
    id, name: TITLE[id] ?? id[0].toUpperCase() + id.slice(1), kind: 'moon', parent: PARENT[String(s.naif)[0]],
    motion: { kind: 'satellite' }, radii: radii(id, FALLBACK_RADIUS[id]), gm: UNWEIGHED.has(id) ? undefined : ROTATION[id]?.gm,
    spin: TUMBLING[id] ?? (ROTATION[id]?.pm ? { kind: 'iau' } : { kind: 'locked' }),
    look: m?.look ?? { color: '#9d978e', style: 'rock' },
    designation: s.iau ? `${PARENT[String(s.naif)[0]][0].toUpperCase()}${PARENT[String(s.naif)[0]].slice(1)} ${s.iau}` : undefined,
    discovered: s.year ? { year: s.year, by: s.by ?? undefined } : undefined, errorDeg: s.maxDeg,
  }
})

/** Everything drawn from the first frame. Small bodies and minor moons join later through the catalogue. */
export const CORE_BODIES: Body[] = [
  { id: 'sun', name: 'Sun', kind: 'star', motion: { kind: 'origin' }, radii: radii('sun'), gm: ROTATION.sun.gm, spin: { kind: 'iau' }, look: { color: '#ffd9a0', style: 'sun', texture: 'sun' } },
  planet('mercury', 'Mercury', { color: '#a79c91', style: 'rock', texture: 'mercury', normal: 'mercury-normal', gain: 1.25 }),
  planet('venus', 'Venus', { color: '#e8cf9a', style: 'gas', texture: 'venus', surface: 'venus-surface', gain: 0.95, atmosphere: VENUS_AIR }),
  planet('earth', 'Earth', { color: '#6f9fd8', style: 'rock', texture: 'earth', normal: 'earth-normal', normalStrength: 1.4, clouds: 'earth-clouds', night: 'earth-night', ocean: 'earth-ocean', gain: 1.35, atmosphere: EARTH_AIR }),
  { id: 'moon', name: 'Moon', kind: 'moon', parent: 'earth', motion: { kind: 'luna' }, radii: radii('moon'), gm: ROTATION.moon.gm, spin: { kind: 'iau' }, look: { color: '#c9c4bb', style: 'rock', texture: 'moon', normal: 'moon-normal', gain: 1.3 }, designation: 'Earth I', errorDeg: 0.1 / 60 },
  planet('mars', 'Mars', { color: '#d2754a', style: 'rock', texture: 'mars', normal: 'mars-normal', gain: 1.15, dusty: true, atmosphere: MARS_AIR }),
  planet('jupiter', 'Jupiter', {
    color: '#d9b38c', style: 'gas', texture: 'jupiter', gain: 1.05, atmosphere: GAS_AIR([0.05, 0.045, 0.04]),
    ring: { inner: 92000, outer: 226000, boost: 1, bands: [
      { inner: 92000, outer: 122500, opacity: 0.008, color: [0.75, 0.6, 0.5] }, { inner: 122500, outer: 129000, opacity: 0.05, color: [0.8, 0.62, 0.5] },
      { inner: 129000, outer: 182000, opacity: 0.006, color: [0.75, 0.6, 0.5] }, { inner: 182000, outer: 226000, opacity: 0.003, color: [0.75, 0.6, 0.5] }] },
  }),
  planet('saturn', 'Saturn', { color: '#e6cf9c', style: 'gas', texture: 'saturn', gain: 0.98, atmosphere: GAS_AIR([0.06, 0.055, 0.04]), ring: { inner: 74500, outer: 140220, texture: 'saturn-ring' } }),
  planet('uranus', 'Uranus', {
    color: '#a9dce0', style: 'gas', texture: 'uranus', gain: 0.95, atmosphere: GAS_AIR([0.02, 0.05, 0.06]),
    ring: { inner: 37000, outer: 51600, boost: 1, bands: [
      { inner: 41780, outer: 41890, opacity: 0.35, color: [0.34, 0.35, 0.37] }, { inner: 42180, outer: 42290, opacity: 0.35, color: [0.34, 0.35, 0.37] }, { inner: 42515, outer: 42625, opacity: 0.35, color: [0.34, 0.35, 0.37] },
      { inner: 44650, outer: 44790, opacity: 0.45, color: [0.34, 0.35, 0.37] }, { inner: 45590, outer: 45730, opacity: 0.45, color: [0.34, 0.35, 0.37] }, { inner: 47110, outer: 47240, opacity: 0.35, color: [0.34, 0.35, 0.37] },
      { inner: 47570, outer: 47690, opacity: 0.45, color: [0.34, 0.35, 0.37] }, { inner: 48240, outer: 48360, opacity: 0.45, color: [0.34, 0.35, 0.37] }, { inner: 51020, outer: 51270, opacity: 0.75, color: [0.42, 0.43, 0.45] }] },
  }, { year: 1781, by: 'William Herschel' }),
  planet('neptune', 'Neptune', {
    color: '#5b86e0', style: 'gas', texture: 'neptune', gain: 1.05, atmosphere: GAS_AIR([0.02, 0.04, 0.09]),
    ring: { inner: 41000, outer: 63200, boost: 1, bands: [
      { inner: 41900, outer: 43900, opacity: 0.02, color: [0.7, 0.62, 0.55] }, { inner: 53100, outer: 53300, opacity: 0.14, color: [0.7, 0.62, 0.55] },
      { inner: 53300, outer: 57200, opacity: 0.012, color: [0.7, 0.62, 0.55] }, { inner: 62850, outer: 63030, opacity: 0.18, color: [0.7, 0.62, 0.55] }] },
  }, { year: 1846, by: 'Johann Galle, from predictions by Urbain Le Verrier' }),
  { ...planet('pluto', 'Pluto', { color: '#d9bd9b', style: 'rock', texture: 'pluto', gain: 1.5, atmosphere: PLUTO_AIR }, { year: 1930, by: 'Clyde Tombaugh' }), kind: 'dwarf', designation: '134340 Pluto' },
  ...moons,
]
