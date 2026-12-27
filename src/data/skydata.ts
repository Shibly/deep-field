import type { Vec3 } from '../ephemeris/vec.ts'
import { DEG, eqToEcl, fromRaDec } from '../ephemeris/vec.ts'
import { dataFile } from './vault.ts'

/** Stars, deep-sky objects and constellations. Positions are J2000 right ascension and declination in degrees. */
export interface Star {
  id: string; ra: number; dec: number; mag: number; bv: number
  /** Parsecs, or null where no reliable parallax exists. */
  distPc: number | null
  /** Milliarcseconds a year, east (already times cos dec) and north. */
  pmRa: number; pmDec: number
  hip: number | null; name: string; bayer: string; flam: string; con: string; spect: string
}
export type DeepKind = 'galaxy' | 'open' | 'globular' | 'nebula' | 'planetary' | 'remnant' | 'group'
export interface DeepSky {
  id: string; code: string; messier: number | null; kind: DeepKind; type: string; ra: number; dec: number; mag: number | null
  /** Apparent size in arcminutes and position angle of the long axis, north through east. */
  major: number | null; minor: number | null; pa: number
  con: string; name: string; aliases: string[]; hubble: string | null; redshift: number | null; distPc: number | null; distFrom: 'published' | 'redshift' | null
  /** Direction in J2000 ecliptic axes, and the magnitude to rank it by, guessed where none is listed. */
  dir: Vec3; rank: number
}
export interface Constellation { id: string; name: string; en: string; gen: string; rank: number; at: [number, number]; lines: [number, number][][] }

export interface SkyData {
  stars: Star[]
  deep: DeepSky[]
  constellations: Constellation[]
  star: Map<string, Star>
  deepById: Map<string, DeepSky>
  con: Map<string, Constellation>
}

const KIND: Record<string, DeepKind> = { G: 'galaxy', GPair: 'galaxy', GTrpl: 'group', GGroup: 'group', OCl: 'open', '*Ass': 'open', GCl: 'globular', PN: 'planetary', SNR: 'remnant' }
const tidy = (s: string) => s.replace(/^the /, '').replace(/\bNeb\b/, 'Nebula').replace(/^(.)/, (c) => c.toUpperCase())
/** Names the catalogue abbreviates or files under something less familiar. */
const RENAME: Record<string, string> = { 'NGC 6705': 'Wild Duck Cluster', 'NGC 104': '47 Tucanae', 'NGC 1976': 'Orion Nebula', 'IC 434': 'Horsehead region', 'NGC 2070': 'Tarantula Nebula', C014: 'Double Cluster', 'NGC 3372': 'Carina Nebula', 'NGC 2237': 'Rosette Nebula', 'NGC 6205': 'Hercules Cluster', 'NGC 598': 'Triangulum Galaxy', 'NGC 5457': 'Pinwheel Galaxy', 'NGC 6611': 'Eagle Nebula', 'NGC 6523': 'Lagoon Nebula', 'NGC 4486': 'Virgo A', 'NGC 5139': 'Omega Centauri', 'NGC 5866': 'Spindle Galaxy', 'IC 4604': 'Rho Ophiuchi Nebula', 'NGC 6960': 'Western Veil Nebula', 'NGC 6992': 'Eastern Veil Nebula', B033: 'Horsehead Nebula' }

const GREEK: Record<string, string> = { Alp: 'Alpha', Bet: 'Beta', Gam: 'Gamma', Del: 'Delta', Eps: 'Epsilon', Zet: 'Zeta', Eta: 'Eta', The: 'Theta', Iot: 'Iota', Kap: 'Kappa', Lam: 'Lambda', Mu: 'Mu', Nu: 'Nu', Xi: 'Xi', Omi: 'Omicron', Pi: 'Pi', Rho: 'Rho', Sig: 'Sigma', Tau: 'Tau', Ups: 'Upsilon', Phi: 'Phi', Chi: 'Chi', Psi: 'Psi', Ome: 'Omega' }

/** Our own galaxy, which no catalogue lists. */
export const GALAXY_ID = 'dso:galaxy'

let data: SkyData | null = null
let loading: Promise<SkyData> | null = null
let all: Promise<SkyData> | null = null
const listeners = new Set<() => void>()
/** Runs when the catalogue grows. Returns a way to stop. */
export function onSkyData(run: () => void) { listeners.add(run); return () => { listeners.delete(run) } }

export const skyData = () => data

export function loadSkyData(): Promise<SkyData> {
  return (loading ??= (async () => {
    const [s, d, c] = await Promise.all([dataFile<{ rows: Row[] }>('stars.json'), dataFile<{ rows: Row[] }>('dso.json'), dataFile<{ items: Constellation[] }>('constellations.json')])
    data = parseSky(s.rows, d.rows, c.items)
    for (const run of listeners) run()
    return data
  })().catch((e: unknown) => { loading = null; throw e }))
}

/** Adds the eleven thousand fainter nebulae, clusters and galaxies. Without them the sky still works, so a failed download is not an error. */
export function loadWholeSky(): Promise<SkyData> {
  return (all ??= Promise.all([loadSkyData(), dataFile<{ rows: Row[] }>('dso-more.json')]).then(([sky, more]) => {
    const deep = byRank([...sky.deep, ...more.rows.map(deepOf)])
    data = { ...sky, deep, deepById: new Map(deep.map((x) => [x.id, x])) }
    for (const run of listeners) run()
    return data
  }, () => { all = null; return loadSkyData() }))
}

const byRank = (xs: DeepSky[]) => xs.sort((a, b) => a.rank - b.rank)
type Row = (number | string | null)[]
function deepOf(r: Row): DeepSky {
  const code = r[0] as string, aliases = String(r[10] ?? '').split(',').map((x) => tidy(x.trim())).filter(Boolean), mag = r[5] as number | null, known = !!r[1] || aliases.length > 0
  return { id: `dso:${code}`, code, messier: r[1] as number | null, kind: KIND[r[2] as string] ?? 'nebula', type: r[2] as string, ra: r[3] as number, dec: r[4] as number, mag, major: r[6] as number | null, minor: (r[7] ?? r[6]) as number | null, pa: (r[8] as number) ?? 0, con: String(r[9]).replace(/^Se[12]$/, 'Ser'), name: RENAME[code] ?? aliases[0] ?? '', aliases, hubble: r[11] as string | null, redshift: r[12] as number | null, distPc: r[13] as number | null, distFrom: r[14] as DeepSky['distFrom'],
    dir: skyDirection(r[3] as number, r[4] as number), rank: mag ?? (known ? 9 : 13) }
}

export function parseSky(starRows: Row[], deepRows: Row[], constellations: Constellation[]): SkyData {
  // Close pairs share one Hipparcos number, so the fainter of them gets a letter.
  const used = new Map<unknown, number>()
  const idOf = (hip: unknown, i: number) => { if (!hip) return `star:n${i}`; const k = used.get(hip) ?? 0; used.set(hip, k + 1); return `star:${hip}${k ? String.fromCharCode(97 + k) : ''}` }
  const stars = starRows.map((r, i) => ({ id: idOf(r[7], i), ra: r[0], dec: r[1], mag: r[2], bv: r[3] ?? 0.6, distPc: r[4] && Number(r[4]) < 1e5 ? r[4] : null, pmRa: r[5], pmDec: r[6], hip: r[7], name: r[8], bayer: r[9], flam: r[10], con: r[11], spect: r[12] }) as Star)
  const deep = byRank(deepRows.filter((r) => !['Other', '**'].includes(r[2] as string)).map(deepOf))
  const cons = [...new Map(constellations.map((c) => [c.id, c])).values()]
  return { stars, deep, constellations: cons, star: new Map(stars.map((x) => [x.id, x])), deepById: new Map(deep.map((x) => [x.id, x])), con: new Map(cons.map((x) => [x.id, x])) }
}

/** The name people use, else its Greek letter or number with its constellation, else its catalogue number. */
export function starName(s: Star, cons: Map<string, Constellation>): string {
  return s.name || starDesignation(s, cons) || (s.hip ? `HIP ${s.hip}` : 'Unnamed star')
}
export function starDesignation(s: Star, cons: Map<string, Constellation>): string {
  const gen = cons.get(s.con)?.gen ?? s.con
  if (s.bayer) { const [g, n] = s.bayer.split('-'); return `${GREEK[g] ?? g}${n ? '¹²³⁴⁵⁶⁷⁸⁹'[Number(n) - 1] ?? '' : ''} ${gen}` }
  return s.flam ? `${s.flam} ${gen}` : ''
}
export const deepName = (d: DeepSky) => d.name || (d.messier ? `Messier ${d.messier}` : codeName(d))
/** Catalogue spelling: "C041" is Caldwell 41, "Mel111" Melotte 111. */
export const codeName = (d: DeepSky) => d.code.replace(/^C0*(\d+)$/, 'Caldwell $1').replace(/^Mel0*/, 'Melotte ').replace(/^B0*(\d+)$/, 'Barnard $1').replace(/^Cl/, 'Collinder ').replace(/^(H|HCG|PGC|UGC|MWSC)0*(\d+)$/, '$1 $2').replace(/^ESO(\d+)-0*(\d+)$/, 'ESO $1-$2')
const KIND_NAME: Record<DeepKind, string> = { galaxy: 'Galaxy', open: 'Open star cluster', globular: 'Globular star cluster', nebula: 'Nebula', planetary: 'Planetary nebula', remnant: 'Supernova remnant', group: 'Group of galaxies' }
export const kindName = (d: DeepSky) => (d.type === '*Ass' ? 'Star cloud' : d.type === 'DrkN' ? 'Dark nebula' : KIND_NAME[d.kind])

/** Direction in the J2000 ecliptic frame. */
export const skyDirection = (raDeg: number, decDeg: number): Vec3 => eqToEcl(fromRaDec(raDeg * DEG, decDeg * DEG))
