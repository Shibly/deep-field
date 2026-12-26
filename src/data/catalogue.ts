import type { Elements, ElementTable } from '../ephemeris/kepler.ts'
import { CORE_BODIES } from './bodies.ts'
import { ROTATION } from '../ephemeris/rotation.ts'
import type { Body, BodyKind, Look } from './types.ts'
import type { YearlyRows } from '../ephemeris/yearly.ts'
import { validateElements } from './validate.ts'
import { dataFile } from './vault.ts'

export const CLASS_NAMES: Record<string, string> = {
  APO: 'Apollo near-Earth asteroid', ATE: 'Aten near-Earth asteroid', AMO: 'Amor near-Earth asteroid', IEO: 'Near-Earth asteroid inside Earth’s orbit', IMB: 'Inner main-belt asteroid', MBA: 'Main-belt asteroid', OMB: 'Outer main-belt asteroid',
  MCA: 'Mars-crossing asteroid', TJN: 'Jupiter Trojan', CEN: 'Centaur', TNO: 'Trans-Neptunian object', PAR: 'Parabolic-orbit comet', HYP: 'Hyperbolic comet', HYA: 'Interstellar object', COM: 'Long-period comet', JFc: 'Jupiter-family comet', JFC: 'Jupiter-family comet', HTC: 'Halley-type comet', ETc: 'Encke-type comet',
}

/** One row of the small-body catalogue, light enough to keep thousands in memory. */
export interface SmallRow {
  id: string
  name: string
  designation: string
  kind: 'asteroid' | 'comet' | 'dwarf'
  class: string
  elements: Elements
  epoch: number
  H?: number
  diameterKm?: number
  albedo?: number
  rotHours?: number
  firstObs?: string
  neo: boolean
  pha: boolean
  gm?: number
  density?: number
  spec?: string
}

export interface MinorMoon { id: string; name: string; parent: string; naif: number; radiusKm: number; year?: number; by?: string; maxDeg: number; orbit: YearlyRows }

const DWARFS = new Set(['ceres', 'eris', 'haumea', 'makemake'])
/** Semi-axes from occultations and spacecraft for bodies that are clearly not round, km. */
const SHAPES: Record<string, [number, number, number]> = {
  haumea: [1050, 840, 537], arrokoth: [18, 10, 5], itokawa: [0.268, 0.147, 0.105], bennu: [0.283, 0.271, 0.249], ryugu: [0.502, 0.502, 0.438], 'churyumov-gerasimenko': [2.4, 2.1, 1.6], halley: [7.6, 4.1, 4.1],
}
/**
 * Bodies made of two lobes. Sizes are published; the lobes are smooth ellipsoids joined along one axis,
 * which is right for Arrokoth and a simplification for 67P.
 */
const LOBES: Record<string, Body['lobes']> = {
  // Keane et al. 2022: 21.2 x 19.9 x 9.05 km and 15.75 x 13.85 x 9.75 km.
  arrokoth: [{ at: [-6.3, 0, 0], radii: [10.6, 9.95, 4.5] }, { at: [11.2, 0, 0], radii: [7.9, 6.9, 4.9] }],
  // ESA/Rosetta: 4.1 x 3.3 x 1.8 km and 2.6 x 2.3 x 1.8 km.
  'churyumov-gerasimenko': [{ at: [-0.65, 0, 0], radii: [0.9, 2.05, 1.65] }, { at: [1.35, 0, 0], radii: [0.95, 1.3, 1.15] }],
}
/** Spin axes, right ascension and declination: Keane et al. 2022 and Preusker et al. 2015. */
const POLES: Record<string, [number, number]> = { arrokoth: [317.5, -24.9], 'churyumov-gerasimenko': [69.5, 64.1] }
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** "1P/Halley" becomes Halley, "(2004 MN4)" is dropped, unnamed objects keep their designation. */
function plainName(full: string, des: string, comet: boolean) {
  const s = full.trim().replace(/`/g, 'ʻ')
  if (comet) { const p = s.match(/^\d+[PDI]\/(.+)$/); return (p?.[1] ?? s).trim() }
  const named = s.match(/^\d+ ([^(]+?)(?: \(.*\))?$/)
  if (named) return named[1].trim()
  return (s.match(/\(([^)]+)\)/)?.[1] ?? des).trim()
}

/** `taken` lists ids already used by moons, since many asteroids share their names. */
export function parseSmallBodies(json: { rows: (string | number | null)[][] }, taken: Iterable<string> = []): SmallRow[] {
  const seen = new Set<string>([...CORE_BODIES.map((b) => b.id), ...taken])
  const out: SmallRow[] = []
  // Comets claim their names first: asteroids are also named after Halley and Encke.
  for (const r of [...json.rows].sort((a, b) => Number(b[2] === 'c') - Number(a[2] === 'c'))) {
    const comet = r[2] === 'c'
    const name = plainName(r[0] as string, r[1] as string, comet)
    let id = slug(name)
    if (seen.has(id)) id = slug(`${name} ${r[1]}`)
    if (seen.has(id)) continue
    const elements: Elements = { e: r[4], q: r[5], i: r[6], node: r[7], peri: r[8], tp: r[9] } as Elements
    if (validateElements(elements)) continue
    seen.add(id)
    const flags = (r[16] as number) ?? 0
    const v = <T>(x: string | number | null) => (x ?? undefined) as T | undefined
    out.push({
      id, name, designation: (r[0] as string).trim().replace(/`/g, 'ʻ'), kind: DWARFS.has(id) ? 'dwarf' : comet ? 'comet' : 'asteroid', class: r[3] as string, elements, epoch: r[10] as number, H: v(r[11]), diameterKm: v(r[12]), albedo: v(r[13]), rotHours: v(r[14]),
      firstObs: v(r[15]), neo: (flags & 1) > 0, pha: (flags & 2) > 0, gm: v(r[18]), density: v(r[19]), spec: v(r[20]),
    })
  }
  return out
}

/** Diameters in km that the JPL database leaves out, from star occultations and thermal measurements. */
export const MEASURED_KM: Record<string, [km: number, source: string]> = {
  eris: [2326, 'Sicardy et al. 2011, star occultation'], makemake: [1430, 'Ortiz et al. 2012, star occultation'], haumea: [1560, 'Ortiz et al. 2017, star occultation'],
  gonggong: [1230, 'Kiss et al. 2019, thermal emission'], quaoar: [1090, 'Morgado et al. 2023, star occultation'], sedna: [995, 'Pál et al. 2012, thermal emission'], orcus: [910, 'Fornasier et al. 2013, thermal emission'],
}

/** Diameter from absolute magnitude, assuming an albedo when none is measured. */
export function smallDiameter(r: SmallRow): { km: number; estimated: boolean } {
  const known = MEASURED_KM[r.id]
  if (known) return { km: known[0], estimated: false }
  if (r.diameterKm) return { km: r.diameterKm, estimated: false }
  if (r.H === undefined || r.kind === 'comet') return { km: 4, estimated: true }
  const p = r.albedo ?? (r.class === 'TNO' ? 0.1 : 0.14)
  return { km: (1329 / Math.sqrt(p)) * 10 ** (-0.2 * r.H), estimated: true }
}

/**
 * Arrokoth's reddening is measured (Grundy et al. 2020). The others are rounded values for objects
 * known to be about as red (Quaoar) or among the reddest there are (Sedna, Gonggong).
 */
const LOOKS: Record<string, Partial<Look>> = {
  ceres: { normal: 'ceres-normal', color: '#8f8b86', gain: 0.62 }, vesta: { texture: 'vesta', color: '#b9b0a4', gain: 1 }, eris: { color: '#dcd9d4', gain: 1.5 }, haumea: { color: '#d8d8da', gain: 1.4 }, makemake: { color: '#d6a98c', gain: 1.4 },
  sedna: { color: '#b8654a', redness: 0.4 }, gonggong: { color: '#a65f4c', redness: 0.4 }, quaoar: { color: '#a08478', redness: 0.28 }, arrokoth: { color: '#a5583f', redness: 0.27 },
}

export function smallBody(r: SmallRow, table?: { rows: ElementTable; maxDeg: number }): Body {
  const d = smallDiameter(r)
  const shape = SHAPES[r.id] ?? (ROTATION[r.id]?.radii as [number, number, number] | undefined)
  const color = r.kind === 'comet' ? '#9ecbd6' : r.kind === 'dwarf' ? '#d6cbbd' : r.class === 'TNO' ? '#a99aa8' : '#a69b8d'
  const spin: Body['spin'] = ROTATION[r.id]?.pm ? { kind: 'iau' } : { kind: 'period', hours: r.rotHours ?? 1e9, pole: POLES[r.id] }
  return {
    id: r.id, name: r.name, kind: r.kind, designation: r.designation, radii: shape ?? [d.km / 2, d.km / 2, d.km / 2], lobes: LOBES[r.id], radiusEstimated: d.estimated && !shape, gm: r.gm ?? ROTATION[r.id]?.gm, spin,
    motion: table ? { kind: 'table', table: table.rows } : { kind: 'elements', elements: r.elements }, errorDeg: table?.maxDeg,
    look: { color, style: 'rock', gain: 0.8, tint: LOOKS[r.id]?.color ?? '#97928c', ...LOOKS[r.id] },
    discovered: r.firstObs ? { year: r.firstObs.slice(0, 4) } : undefined,
    small: { class: r.class, H: r.H, albedo: r.albedo, rotHours: r.rotHours, firstObs: r.firstObs, neo: r.neo, pha: r.pha, density: r.density, spec: r.spec, epoch: r.epoch },
  }
}

export const minorMoonBody = (m: MinorMoon): Body => ({
  id: m.id, name: m.name, kind: 'moon', parent: m.parent, motion: { kind: 'yearly', rows: m.orbit }, radii: [m.radiusKm, m.radiusKm, m.radiusKm], radiusEstimated: true, sizeUnknown: m.radiusKm === 2, spin: { kind: 'period', hours: 1e9 },
  look: { color: '#8f8a84', style: 'rock' }, discovered: m.year ? { year: m.year, by: m.by } : undefined, errorDeg: m.maxDeg, minor: true,
})

export const PROBE_NAMES: Record<string, string> = { 'voyager-1': 'Voyager 1', 'voyager-2': 'Voyager 2', 'pioneer-10': 'Pioneer 10', 'pioneer-11': 'Pioneer 11', 'new-horizons': 'New Horizons' }
/** `rows` hold barycentric Julian date, km and km/s. */
export const probeBody = (id: string, rows: number[][]): Body => ({
  id, name: PROBE_NAMES[id], kind: 'probe', motion: { kind: 'track', rows }, radii: [0.002, 0.002, 0.002], spin: { kind: 'period', hours: 1e9 }, look: { color: '#9cc7da', style: 'rock' },
})

export interface Catalogue { small: SmallRow[]; smallById: Map<string, SmallRow>; tables: Record<string, { rows: ElementTable; maxDeg: number }>; moons: MinorMoon[]; probes: Record<string, number[][]> }

/** Comet Encke is missing from the bulk query, so its row comes from its own table of elements. */
export function addTabled(rows: SmallRow[], tables: Catalogue['tables']): SmallRow[] {
  const t = tables.encke?.rows
  if (!t || rows.some((r) => r.id === 'encke')) return rows
  const now = t.reduce((a, b) => (Math.abs(b[0] - 2461000) < Math.abs(a[0] - 2461000) ? b : a))
  const [epoch, e, q, i, node, peri, tp] = now
  return [...rows, { id: 'encke', name: 'Encke', designation: '2P/Encke', kind: 'comet', class: 'ETc', elements: { e, q, i, node, peri, tp }, epoch, neo: true, pha: false }]
}

const get = async <T,>(name: string): Promise<T | null> => {
  try { return await dataFile<T>(`${name}.json`) } catch { return null }
}

let pending: Promise<Catalogue> | null = null
/** Loads once. A missing file leaves its section empty and the rest of the app working. */
export function loadCatalogue(): Promise<Catalogue> {
  pending ??= (async () => {
    const [small, tables, moons, probes] = await Promise.all([
      get<{ rows: (string | number | null)[][] }>('smallbodies'), get<Catalogue['tables']>('orbit-tables'), get<{ rows: MinorMoon[] }>('minor-moons'), get<Record<string, number[][]>>('probes'),
    ])
    const rows = addTabled(small ? parseSmallBodies(small, moons?.rows.map((m) => m.id)) : [], tables ?? {})
    return { small: rows, smallById: new Map(rows.map((r) => [r.id, r])), tables: tables ?? {}, moons: moons?.rows ?? [], probes: probes ?? {} }
  })()
  return pending
}

export const kindOrder: BodyKind[] = ['star', 'planet', 'dwarf', 'moon', 'asteroid', 'comet', 'probe']
export const coreBody = (id: string) => CORE_BODIES.find((b) => b.id === id)
