/**
 * Downloads the JPL Horizons state vectors that the data build fits and tests against.
 * Results are cached in tools/cache/horizons so a rebuild needs no network.
 * JPL asks API clients to make one request at a time, so this is sequential on purpose.
 *
 * Usage: node tools/fetch-horizons.ts
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('./cache/horizons/', import.meta.url))
const J2000 = 2451545.0
const HALF_SPAN = 18262 // days: 1950 to 2050

import type { State } from './fetch-horizons-types.ts'

/** [name, NAIF id, Horizons centre, approximate period in days] */
const MOONS: [string, string, string, number][] = [
  ['phobos', '401', '499', 0.3189], ['deimos', '402', '499', 1.2624],
  ['io', '501', '599', 1.769], ['europa', '502', '599', 3.551],
  ['ganymede', '503', '599', 7.155], ['callisto', '504', '599', 16.69],
  ['amalthea', '505', '599', 0.4982], ['himalia', '506', '599', 250.6],
  ['thebe', '514', '599', 0.6745], ['adrastea', '515', '599', 0.2983], ['metis', '516', '599', 0.2948],
  ['mimas', '601', '699', 0.9424], ['enceladus', '602', '699', 1.3702], ['tethys', '603', '699', 1.8878],
  ['dione', '604', '699', 2.7369], ['rhea', '605', '699', 4.5175], ['titan', '606', '699', 15.945],
  ['hyperion', '607', '699', 21.277], ['iapetus', '608', '699', 79.33], ['phoebe', '609', '699', 548.0],
  ['prometheus', '616', '699', 0.613], ['pandora', '617', '699', 0.6285], ['pan', '618', '699', 0.575],
  ['ariel', '701', '799', 2.5204], ['umbriel', '702', '799', 4.1442], ['titania', '703', '799', 8.7059],
  ['oberon', '704', '799', 13.4632], ['miranda', '705', '799', 1.4135], ['puck', '715', '799', 0.7618],
  ['triton', '801', '899', 5.8769], ['nereid', '802', '899', 360.13], ['larissa', '807', '899', 0.5548],
  ['proteus', '808', '899', 1.1223],
  ['charon', '901', '999', 6.3872], ['nix', '902', '9', 24.855], ['hydra', '903', '9', 38.202],
  ['kerberos', '904', '9', 32.168], ['styx', '905', '9', 20.162],
]

const PLANETS: [string, string][] = [
  // Mars outward use the system barycentre: only it has long-range coverage, and it is what
  // planetary theories such as VSOP87 describe.
  ['mercury', '199'], ['venus', '299'], ['earth', '399'], ['mars', '4'], ['jupiter', '5'],
  ['saturn', '6'], ['uranus', '7'], ['neptune', '8'], ['pluto', '9'],
]

const PROBES: [string, string, number][] = [
  ['voyager-1', '-31', 1977.70], ['voyager-2', '-32', 1977.66], ['pioneer-10', '-23', 1972.20],
  ['pioneer-11', '-24', 1973.30], ['new-horizons', '-98', 2006.10],
]

/** Deterministic pseudo-random numbers so the hold-out set is reproducible. */
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const jdOfYear = (y: number) => J2000 + (y - 2000) * 365.25

async function query(target: string, center: string, times: number[]): Promise<State[]> {
  const sorted = [...new Set(times.map((t) => t.toFixed(6)))].map(Number).sort((a, b) => a - b)
  const input = [
    '!$$SOF', `COMMAND='${target}'`, "OBJ_DATA='NO'", "MAKE_EPHEM='YES'", "EPHEM_TYPE='VECTORS'",
    `CENTER='500@${center}'`, "REF_PLANE='ECLIPTIC'", "REF_SYSTEM='ICRF'", "OUT_UNITS='KM-S'",
    "VEC_TABLE='2'", "VEC_CORR='NONE'", "CSV_FORMAT='YES'", "TLIST_TYPE='JD'", 'TLIST=',
    ...sorted.map((t) => `'${t}'`), '!$$EOF',
  ].join('\n')
  const body = new FormData()
  body.set('format', 'json')
  body.set('input', new Blob([input], { type: 'text/plain' }), 'q.txt')
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('https://ssd.jpl.nasa.gov/api/horizons_file.api', { method: 'POST', body, signal: AbortSignal.timeout(60000) })
    const text = await res.text()
    if (res.ok) {
      const { result } = JSON.parse(text) as { result: string }
      const table = result.split('$$SOE')[1]?.split('$$EOE')[0]
      if (!table) throw new Error(result.slice(-600))
      return table.trim().split('\n').map((l) => {
        const c = l.split(',')
        return [Number(c[0]), ...c.slice(2, 8).map(Number)] as unknown as State
      })
    }
    if (attempt === 3) throw new Error(`${res.status} ${text.slice(0, 200)}`)
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
  }
}

async function save(name: string, run: () => Promise<unknown>) {
  const file = `${OUT}${name}.json`
  if (existsSync(file)) return
  try {
    writeFileSync(file, JSON.stringify(await run()))
    console.log('ok', name)
  } catch (e) {
    console.log('FAILED', name, String(e).slice(0, 500))
    process.exitCode = 1
  }
}

mkdirSync(OUT, { recursive: true })

for (const [name, id] of PLANETS) {
  const years = [-1000, 0, 1000, 1600, 1700, 1800, 1900, 1950, 1975, 2000, 2010.3, 2026.99, 2035.6, 2050, 2100, 2200, 2500, 3000]
  await save(`planet-${name}`, () => query(id, '10', years.map(jdOfYear)))
}
await save('planet-moon', () => query('301', '399', [-1000, 0, 1000, 1600, 1800, 1900, 1950, 1975, 2000, 2010.3, 2026.99, 2035.6, 2050, 2100, 2200, 2500, 3000].map(jdOfYear)))

for (const [name, id, center, period] of MOONS) {
  await save(`moon-${name}`, async () => {
    const rnd = mulberry(Number(id))
    const fit = new Set<number>([J2000])
    // Geometric spacing lets the fit track phase without losing count of revolutions.
    for (let d = 0.07 * period; d < HALF_SPAN; d *= 1.12) fit.add(J2000 + d).add(J2000 - d)
    for (let i = 0; i < 160; i++) fit.add(J2000 + (rnd() * 2 - 1) * HALF_SPAN)
    const test = Array.from({ length: 60 }, () => J2000 + (rnd() * 2 - 1) * HALF_SPAN)
    return { id, center, period, fit: await query(id, center, [...fit]), test: await query(id, center, test) }
  })
}

for (const [name, id, start] of PROBES) {
  await save(`probe-${name}`, () => {
    const t: number[] = []
    // Dense through the planetary encounters, sparse on the long cruise after them.
    for (let y = start; y < 2049; y += y < 1990 || (start > 2000 && y < 2016) ? 0.04 : 0.5) t.push(jdOfYear(y))
    return query(id, '10', t)
  })
}

/** Small bodies people look for by name. Sampled so planetary perturbations are carried in the data. */
const NOTABLE: [string, string][] = [
  ['ceres', '1;'], ['pallas', '2;'], ['juno', '3;'], ['vesta', '4;'], ['hygiea', '10;'], ['psyche', '16;'], ['ida', '243;'], ['eros', '433;'],
  ['bennu', '101955;'], ['ryugu', '162173;'], ['itokawa', '25143;'], ['apophis', '99942;'], ['didymos', '65803;'], ['phaethon', '3200;'],
  ['chiron', '2060;'], ['chariklo', '10199;'], ['eris', '136199;'], ['haumea', '136108;'], ['makemake', '136472;'], ['quaoar', '50000;'],
  ['sedna', '90377;'], ['orcus', '90482;'], ['gonggong', '225088;'], ['arrokoth', '486958;'],
  ['halley', 'DES=1P;CAP;NOFRAG'], ['churyumov-gerasimenko', 'DES=67P;CAP;NOFRAG'], ['encke', 'DES=2P;CAP;NOFRAG'], ['tempel-1', 'DES=9P;CAP;NOFRAG'],
]
for (const [name, id] of NOTABLE) {
  await save(`table-${name}`, async () => {
    const table: number[] = []
    // Bennu's published solution starts in 1900, a day after the first grid point.
    const from = name === 'bennu' ? 1902.5 : 1900
    for (let y = from; y <= 2100; y += 2.5) table.push(jdOfYear(y))
    // Apophis passes inside the ring of geostationary satellites on 13 April 2029, which rewrites its orbit.
    if (name === 'apophis') for (let d = -40; d <= 40; d += d >= -4 && d < 4 ? 0.25 : 4) table.push(2462240.4 + d)
    const rnd = mulberry(name.length * 7919)
    const test = Array.from({ length: 24 }, () => jdOfYear(from + rnd() * (2100 - from)))
    return { id, table: await query(id, '10', table), test: await query(id, '10', test) }
  })
}
