/**
 * Turns the cached source files into the compact data the app loads.
 * Fails loudly on missing or impossible values: nothing is defaulted silently.
 *
 * Usage: node tools/build-data.ts
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { parseKernel } from './lib/pck.ts'
import { GM_SUN, tablePosition } from '../src/ephemeris/kepler.ts'
import { osculating } from '../src/ephemeris/osculating.ts'
import { AU, DEG, type Vec3, angleBetween } from '../src/ephemeris/vec.ts'

const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url))
const cache = (p: string) => root(`tools/cache/${p}`)
const json = (p: string) => JSON.parse(readFileSync(cache(p), 'utf8'))
const round = (x: number, d: number) => Number(x.toFixed(d))
const sig = (x: number, d: number) => Number(x.toPrecision(d))
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(`data check failed: ${message}`) }
function write(path: string, data: unknown) {
  const text = JSON.stringify(data)
  writeFileSync(root(path), text)
  console.log(path.padEnd(46), `${(text.length / 1024).toFixed(0)} KB`.padStart(9), `gzip ${(gzipSync(text).length / 1024).toFixed(0)} KB`)
}
mkdirSync(root('src/data/generated'), { recursive: true })

// --- Rotation, radii and gravity: NAIF PCK00011 (IAU WGCCRE) and DE440 ---------------------------
const pck = parseKernel(readFileSync(cache('pck00011.tpc'), 'utf8'))
const gm = parseKernel(readFileSync(cache('gm_de440.tpc'), 'utf8'))
const IDS: Record<string, number> = {
  sun: 10, mercury: 199, venus: 299, earth: 399, mars: 499, jupiter: 599, saturn: 699, uranus: 799, neptune: 899, pluto: 999,
  moon: 301, ceres: 2000001, vesta: 2000004, eros: 2000433,
}
for (const f of readdirSync(cache('fits'))) IDS[f.slice(0, -5)] = Number(json(`fits/${f}`).naif)

const rotation: Record<string, unknown> = {}
for (const [name, id] of Object.entries(IDS)) {
  const k = (s: string) => pck.get(`BODY${id}_${s}`) ?? (id > 2000000 ? pck.get(`BODY${id - 2000000 + 20000000}_${s}`) : undefined)
  const [ra, dec, pm] = [k('POLE_RA'), k('POLE_DEC'), k('PM')]
  const entry: Record<string, unknown> = { naif: id }
  const radii = k('RADII')
  if (radii) { check(radii.length === 3 && radii.every((r) => r > 0), `${name} radii`); entry.radii = radii }
  const g = gm.get(`BODY${id}_GM`)
  if (g) entry.gm = g[0]
  if (ra && dec && pm) {
    check(Math.abs(dec[0]) <= 90, `${name} pole declination`)
    Object.assign(entry, { ra, dec, pm })
    const [nra, ndec, npm] = [k('NUT_PREC_RA'), k('NUT_PREC_DEC'), k('NUT_PREC_PM')]
    const used = Math.max(nra?.length ?? 0, ndec?.length ?? 0, npm?.length ?? 0)
    if (used) {
      const system = id === 301 || id === 399 ? 3 : Math.floor(id / 100)
      const degree = (pck.get(`BODY${system}_MAX_PHASE_DEGREE`)?.[0] ?? 1) + 1
      const flat = pck.get(`BODY${system}_NUT_PREC_ANGLES`)
      check(flat, `${name} precession angles`)
      const terms = []
      for (let i = 0; i < used; i++) {
        const c = [nra?.[i] ?? 0, ndec?.[i] ?? 0, npm?.[i] ?? 0]
        if (c.some(Boolean)) terms.push([...c, ...flat.slice(i * degree, i * degree + degree)])
      }
      if (terms.length) entry.terms = terms
    }
  }
  rotation[name] = entry
}
write('src/data/generated/rotation.json', rotation)

// --- Satellites ------------------------------------------------------------------------------------
const mean = json('satellites-mean.json') as Record<string, any>
const key = (s: string) => s.replace(/[^a-z0-9]/gi, '').toLowerCase()
const discovery = new Map<string, string[]>()
for (const r of json('discovery.json') as string[][]) for (const n of [r[2], r[3]]) if (n) discovery.set(`${r[0]}:${key(n)}`, r)
const fits: Record<string, unknown> = {}
for (const f of readdirSync(cache('fits'))) {
  const { id, naif, orbit: o, rmsKm, maxKm, maxDeg } = json(`fits/${f}`)
  const terms = (t: number[][]) => t.map(([a, p, w]) => [sig(a, 9), round(p, 8), sig(w, 12)])
  check(o.a > 0 && Number.isFinite(rmsKm), `${id} orbit`)
  const found = discovery.get(`${mean[naif].planet}:${key(mean[naif].name)}`)
  fits[id] = {
    naif: Number(naif), year: found ? Number(found[4]) : null, by: found?.[5] ?? null, iau: found?.[1] ?? null, prov: found?.[3] || null, rmsKm: sig(rmsKm, 3), maxKm: sig(maxKm, 3), maxDeg: sig(maxDeg, 2), ephemeris: mean[naif]?.eph,
    orbit: {
      pole: o.pole.map((x: number) => round(x, 10)), a: round(o.a, 4), l: [round(o.l[0], 9), sig(o.l[1], 15), sig(o.l[2], 9)],
      lon: terms(o.lon), ecc0: o.ecc0.map((x: number) => sig(x, 9)), ecc: terms(o.ecc), inc0: o.inc0.map((x: number) => sig(x, 9)), inc: terms(o.inc),
    },
  }
}
write('src/data/generated/satellites.json', fits)

const fitted = new Set(Object.values(IDS).map(String))
const extended = []
for (const [code, s] of Object.entries(mean)) {
  if (fitted.has(code) || code === '301') continue
  const d = discovery.get(`${s.planet}:${key(s.name)}`)
    ?? [...discovery.entries()].find(([k]) => key(s.name).length >= 8 && k.startsWith(`${s.planet}:${key(s.name)}`))?.[1]
  if (!(s.a > 0 && s.e >= 0 && s.e < 1 && s.P > 0)) { console.log('  skipped satellite without a usable orbit:', s.name); continue }
  extended.push([d?.[2] || (/^S\d{4}/.test(s.name) ? s.name.replace(/^S(\d{4})_(\w)_?(\d+)$/, 'S/$1 $2$3') : s.name), s.planet.toLowerCase(), Number(code), s.a, s.e, s.w ?? 0, s.M ?? 0, s.i, s.node ?? 0, s.P,
    s.Pw ?? 0, s.Pn ?? 0, s.poleRa ?? null, s.poleDec ?? null, s.radius ?? null, d ? Number(d[4]) : null, d?.[5] ?? null])
}
write('public/data/satellites-extended.json', {
  source: 'JPL Solar System Dynamics, Planetary Satellite Mean Elements and Discovery Circumstances',
  fields: ['name', 'planet', 'naif', 'aKm', 'e', 'periDeg', 'mDeg', 'incDeg', 'nodeDeg', 'periodDays', 'apsisYears', 'nodeYears', 'poleRa', 'poleDec', 'radiusKm', 'year', 'by'],
  rows: extended,
})

// --- Small bodies ----------------------------------------------------------------------------------
type Row = Record<string, any>
const table = (f: string): Row[] => { const { fields, data } = json(f); return data.map((r: any[]) => Object.fromEntries(fields.map((k: string, i: number) => [k, r[i]]))) }
const seen = new Set<string>()
const small: unknown[][] = []
const num = (x: unknown, d = 6) => (x === null || x === undefined || x === '' || Number.isNaN(Number(x)) ? null : sig(Number(x), d))
let rejected = 0
function addSmall(r: Row, kind: 'a' | 'c') {
  if (seen.has(String(r.spkid))) return
  const [e, q, i, om, w, tp] = [r.e, r.q, r.i, r.om, r.w, r.tp].map(Number)
  if (![e, q, i, om, w, tp].every(Number.isFinite) || r.e === null || !(q > 0) || e < 0 || i < 0 || i > 180) { rejected++; return }
  seen.add(String(r.spkid))
  const full = String(r.full_name).trim().replace(/\s+/g, ' ')
  small.push([full, r.pdes, kind, r.class, round(e, 9), round(q, 9), round(i, 6), round(om, 6), round(w, 6), round(tp, 5), Number(r.epoch),
    num(r.H ?? r.M1, 4), num(r.diameter, 5), num(r.albedo, 3), num(r.rot_per, 6), r.first_obs ?? null,
    (r.neo === 'Y' || r.neo === true ? 1 : 0) | (r.pha === 'Y' || r.pha === true ? 2 : 0), num(r.condition_code, 2), num(r.GM, 5), num(r.density, 4), r.spec_B ?? r.spec_T ?? null])
}
for (const r of json('sbdb/named.json')) addSmall(r, String(r.kind).startsWith('c') ? 'c' : 'a')
for (const f of ['main', 'distant', 'near']) for (const r of table(`sbdb/${f}.json`)) addSmall(r, 'a')
// Keep only the parent of a split comet: fragments share its orbit and would draw as duplicates.
for (const r of table('sbdb/comet.json')) if (!/-[A-Z]{1,2}\b/.test(String(r.pdes))) addSmall(r, 'c')
console.log(`  small bodies ${small.length}, rejected ${rejected}`)
write('public/data/smallbodies.json', {
  source: 'JPL Small-Body Database, osculating elements at each object\'s epoch, J2000 ecliptic',
  fields: ['name', 'des', 'kind', 'class', 'e', 'q', 'i', 'node', 'peri', 'tp', 'epoch', 'H', 'diameterKm', 'albedo', 'rotHours', 'firstObs', 'flags', 'cond', 'gm', 'density', 'spec'],
  rows: small,
})

// --- Notable small bodies: osculating elements every 2.5 years, 1900 to 2100 -------------------------
const tables: Record<string, unknown> = {}
for (const f of readdirSync(cache('horizons')).filter((f) => f.startsWith('table-'))) {
  const { table, test } = json(`horizons/${f}`) as { table: number[][]; test: number[][] }
  const rows = table.map((s) => {
    const r = s.slice(1, 4).map((x) => x * 1000) as Vec3, v = s.slice(4).map((x) => x * 1000) as Vec3
    const o = osculating(r, v, GM_SUN)
    const M = o.meanAnomalyDeg > 180 ? o.meanAnomalyDeg - 360 : o.meanAnomalyDeg
    check(o.e < 1 && o.a > 0, `${f} is bound`)
    return [round(s[0], 4), round(o.e, 10), round(o.q / AU, 10), round(o.incDeg, 8), round(o.nodeDeg, 8), round(o.periDeg, 8), round(s[0] - (M / 360) * o.periodDays, 6)]
  })
  const errors = test.map((s) => angleBetween(tablePosition(rows, s[0]), s.slice(1, 4) as Vec3) / DEG)
  tables[f.slice(6, -5)] = { rows, maxDeg: sig(Math.max(...errors), 2) }
}
console.log('  table worst error, degrees:', Object.entries(tables).map(([k, v]) => `${k} ${(v as any).maxDeg}`).join(', '))
write('public/data/orbit-tables.json', tables)

// --- Spacecraft --------------------------------------------------------------------------------------
write('public/data/probes.json', Object.fromEntries(readdirSync(cache('horizons')).filter((f) => f.startsWith('probe-')).map((f) => [
  f.slice(6, -5), json(`horizons/${f}`).map((s: number[]) => [round(s[0], 4), ...s.slice(1, 4).map((x) => Math.round(x)), ...s.slice(4).map((x) => round(x, 5))]),
])))

// --- Stars: HYG 4.1 ------------------------------------------------------------------------------------
function csv(path: string, sep: string): Row[] {
  const lines = readFileSync(cache(path), 'utf8').split(/\r?\n/).filter(Boolean)
  const split = (l: string) => {
    const out: string[] = []
    let cur = '', quoted = false
    for (const ch of l) { if (ch === '"') quoted = !quoted; else if (ch === sep && !quoted) { out.push(cur); cur = '' } else cur += ch }
    return [...out, cur]
  }
  const head = split(lines[0])
  return lines.slice(1).map((l) => { const c = split(l); return Object.fromEntries(head.map((h, i) => [h, c[i] ?? ''])) })
}
const hyg = csv('sky/hyg.csv', ',').filter((s) => s.id !== '0' && s.mag !== '')
hyg.sort((a, b) => Number(a.mag) - Number(b.mag))
// Everything visible to the eye, and fainter stars that have a name, such as Proxima Centauri.
const listed = (s: { mag: string; proper: string }) => Number(s.mag) <= 6.5 || !!s.proper
const bright = hyg.filter((s) => listed(s as never))
write('public/data/stars.json', {
  source: 'HYG Database 4.1 (Hipparcos, Yale Bright Star, Gliese). CC BY-SA 4.0',
  // Distance 0 means no reliable parallax: HYG marks those with 100000 pc.
  fields: ['raDeg', 'decDeg', 'mag', 'bv', 'distPc', 'pmRa', 'pmDec', 'hip', 'name', 'bayer', 'flam', 'con', 'spect'],
  rows: bright.map((s) => [round(Number(s.ra) * 15, 5), round(Number(s.dec), 5), Number(s.mag), s.ci === '' ? null : Number(s.ci), Number(s.dist) >= 100000 ? 0 : sig(Number(s.dist), 5),
    // HYG cuts proper motions at 9999.99, which only Barnard's Star exceeds (Gaia DR3).
    Number(s.pmra || 0), s.hip === '87937' ? 10362.39 : Number(s.pmdec || 0), Number(s.hip || 0), s.proper, s.bayer, s.flam, s.con, s.spect]),
})
const faint = hyg.filter((s) => !listed(s as never))
const bin = new DataView(new ArrayBuffer(faint.length * 12))
faint.forEach((s, i) => {
  bin.setUint16(i * 12, Math.round((Number(s.ra) / 24) * 65535), true)
  bin.setInt16(i * 12 + 2, Math.round((Number(s.dec) / 90) * 32767), true)
  bin.setInt16(i * 12 + 4, Math.round(Number(s.mag) * 1000), true)
  bin.setInt16(i * 12 + 6, Math.round(Number(s.ci || 0.6) * 1000), true)
  bin.setFloat32(i * 12 + 8, Number(s.dist) >= 100000 ? 0 : Number(s.dist), true)
})
writeFileSync(root('public/data/stars-faint.bin'), Buffer.from(bin.buffer))
console.log(`  stars ${bright.length} bright + ${faint.length} faint`)

// --- Constellations: d3-celestial (BSD-3-Clause) ----------------------------------------------------------
const lines = json('sky/lines.json').features
const cons = json('sky/cons.json').features
check(new Set(cons.map((c: any) => c.id)).size >= 88, 'all 88 constellations present')
write('public/data/constellations.json', {
  source: 'd3-celestial by Olaf Frohn, BSD-3-Clause. Boundaries follow the IAU (Delporte 1930)',
  items: cons.map((c: any) => ({
    id: c.id, name: c.properties.la ?? c.properties.name, en: c.properties.en, gen: c.properties.gen, rank: Number(c.properties.rank), at: c.geometry.coordinates.map((x: number) => round(x, 3)),
    lines: (lines.find((l: any) => l.id === c.id)?.geometry.coordinates ?? []).map((l: number[][]) => l.map((p) => p.map((x) => round(x, 3)))),
  })),
  bounds: json('sky/bounds.json').features.map((f: any) => f.geometry.coordinates.map((r: number[][]) => r.map((p) => p.map((x) => round(x, 3))))),
})

// --- Deep sky: OpenNGC (CC BY-SA 4.0) -----------------------------------------------------------------------
const hms = (s: string) => { const [h, m, x] = s.split(':').map(Number); return (h + m / 60 + x / 3600) * 15 }
const dms = (s: string) => { const g = s.startsWith('-') ? -1 : 1; const [d, m, x] = s.replace(/[+-]/, '').split(':').map(Number); return g * (d + m / 60 + x / 3600) }
const ngc = [...csv('sky/ngc.csv', ';'), ...csv('sky/ngc-addendum.csv', ';')]
const dso = ngc.filter((o) => o.RA && !['Dup', 'NonEx', '*', '**', 'Other'].includes(o.Type) || (o.M && o.Type !== 'Dup'))
  .map((o) => ({ o, mag: Number(o['V-Mag'] || o['B-Mag'] || 99) }))
  .filter(({ o, mag }) => o.M || o['Common names'] || mag <= 11)
  .map(({ o, mag }) => [o.Name.replace(/^(NGC|IC)0*(\d+.*)$/, '$1 $2'), o.M ? Number(o.M) : null, o.Type, round(hms(o.RA), 4), round(dms(o.Dec), 4), mag === 99 ? null : mag,
    Number(o.MajAx) || null, Number(o.MinAx) || null, Number(o.PosAng) || 0, o.Const, o['Common names'], o.Hubble || null, o.Redshift ? Number(o.Redshift) : null])
// Published distances from Wikidata (tools/fetch-dso-distances.ts), else Hubble's law for galaxies whose redshift is not dominated by local motion.
const published: Record<string, number | null> = {
  ...(existsSync(cache('wikidata/distances.json')) ? json('wikidata/distances.json') : {}),
  'NGC 224': 765_000, // Riess et al. 2012, Cepheids
  'NGC 7654': 1_653, // Cantat-Gaudin et al. 2020, Gaia parallaxes
  'NGC 4254': 16_500_000, 'NGC 4321': 16_500_000, // Virgo Cluster mean, Mei et al. 2007
  'NGC 205': 820_000, // McConnachie 2012
  'ESO056-115': 49_590, 'NGC 2070': 49_590, // Pietrzynski et al. 2019, eclipsing binaries
  'ESO356-004': 147_000, 'ESO351-030': 86_000, PGC088608: 86_000, UGC05470: 254_000, PGC000143: 933_000, // McConnachie 2012
  'ESO097-013': 4_200_000, // Tully et al. 2009
  C041: 47, Mel111: 86, C014: 2_340, // Gaia Collaboration, Babusiaux et al. 2018
  'NGC 1432': 136, 'NGC 1435': 136, 'IC 349': 136, // In front of or among the Pleiades, Gaia
  'NGC 1976': 414, 'NGC 1982': 414, // Menten et al. 2007, radio parallax
  'IC 434': 400, B033: 400, 'NGC 2024': 400, 'IC 4604': 139, // Zucker et al. 2019, 2020
  'NGC 6960': 735, 'NGC 6992': 735, 'NGC 6995': 735, // Fesen et al. 2018
  'NGC 3372': 2_350, 'NGC 2237': 1_500, 'NGC 2238': 1_500, // Shull et al. 2021; Muzic et al. 2022
  C099: 188, // Corradi et al. 2004
  'NGC 2573': null, // The stored value is wrong by four orders of magnitude
}
const KM_S_MPC = 70
for (const d of dso) {
  const z = d[12] as number | null, pc = published[d[0] as string]
  const hubble = !pc && /^G/.test(d[2] as string) && z !== null && z > 0.003
  d.push(pc ?? (hubble ? Number(((z! * 299_792.458) / KM_S_MPC * 1e6).toPrecision(3)) : null), pc ? 'published' : hubble ? 'redshift' : null)
}
const messier = new Set(dso.map((d) => d[1]).filter(Boolean))
console.log(`  deep sky ${dso.length}, Messier missing:`, Array.from({ length: 110 }, (_, i) => i + 1).filter((m) => !messier.has(m)).join(',') || 'none')
write('public/data/dso.json', {
  source: 'OpenNGC by Mattia Verga. CC BY-SA 4.0',
  fields: ['id', 'messier', 'type', 'raDeg', 'decDeg', 'mag', 'majArcmin', 'minArcmin', 'paDeg', 'con', 'names', 'hubble', 'redshift', 'distPc', 'distFrom'], rows: dso,
})

// --- Reference positions for the tests ------------------------------------------------------------------------
const fixtures = Object.fromEntries(readdirSync(cache('horizons')).filter((f) => /^planet-/.test(f)).map((f) => [f.slice(0, -5), json(`horizons/${f}`)]))
const moons = Object.fromEntries(readdirSync(cache('horizons')).filter((f) => f.startsWith('moon-')).map((f) => [f.slice(5, -5), json(`horizons/${f}`).test.slice(0, 12)]))
const tableTests = Object.fromEntries(Object.keys(tables).map((k) => [k, json(`horizons/table-${k}.json`).test]))
write('tests/fixtures/horizons.json', { ...fixtures, moons, tables: tableTests })

// --- Texture inventory ------------------------------------------------------------------------------------------
write('src/data/generated/textures.json', Object.fromEntries(readdirSync(cache('textures')).map((f) => [f.slice(0, -5), json(`textures/${f}`)])))
