/** Packs yearly elements for minor moons and measures each against positions that were not used to build it. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { angleBetween, DEG, type Vec3 } from '../src/ephemeris/vec.ts'
import { type YearlyRows, toEquinoctial, yearlyPosition } from '../src/ephemeris/yearly.ts'

const dir = new URL('./cache/minor-moons/', import.meta.url)
const meta = new Map((JSON.parse(readFileSync(new URL('../public/data/satellites-extended.json', import.meta.url), 'utf8')).rows as any[][]).map((r) => [r[2], r]))
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const out = [], dropped: string[] = []

for (const file of readdirSync(dir)) {
  const { name, naif, el, hold } = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as { name: string; naif: number; el: number[][]; hold: number[][] }
  const m = meta.get(naif)!
  const retro = el[0][3] > 90
  // Horizons columns: JD, e, q, i, node, peri, tp, n (deg/s), M, nu, a
  let rows = el.map((r) => { const [L, k, h, q, p] = toEquinoctial(r[1], r[3], r[4], r[5], r[8], retro); return [r[0], L, r[10], k, h, q, p] })
  // Count whole turns between samples with the long-term period.
  const unwrap = (periodDays: number) => {
    const o = rows.map((r) => [...r])
    for (let i = 1; i < o.length; i++) {
      const want = o[i - 1][1] + (360 * (o[i][0] - o[i - 1][0])) / periodDays
      o[i][1] += 360 * Math.round((want - o[i][1]) / 360)
    }
    return { retro, rows: o } as YearlyRows
  }
  const err = (y: YearlyRows) => Math.max(...hold.map((h) => angleBetween(yearlyPosition(y, h[0]), h.slice(1, 4) as Vec3) / DEG))
  const osc = el.reduce((s, r) => s + 360 / (r[7] * 86400), 0) / el.length
  // Fast inner moons turn hundreds of times a year, so a tiny period error can miscount by a whole turn.
  const year = 365.25, base = [m[9] as number, osc].filter((p) => p > 0)
  const tries = base.flatMap((p) => (p < 5 ? [0, -1, 1, -2, 2, -3, 3] : [0]).map((k) => year / (year / p + k)))
  const best = tries.map(unwrap).map((y) => ({ y, e: err(y) })).sort((a, b) => a.e - b.e)[0]
  if (!(best.e < 35)) { dropped.push(`${name} ${best.e.toFixed(0)}`); continue }
  rows = best.y.rows.map((r) => [r[0], +r[1].toFixed(2), +r[2].toPrecision(6), ...r.slice(3).map((x) => +x.toFixed(4))])
  const y = { retro, rows }
  // Radius: JPL's when measured, otherwise from typical brightness of the group is unknown, so 2 km is assumed.
  out.push({ id: slug(name), name, parent: m[1], naif, radiusKm: m[14] ?? 2, year: m[15] ?? undefined, by: m[16] ?? undefined, maxDeg: +err(y).toFixed(1), orbit: y })
}
out.sort((a, b) => a.naif - b.naif)
const e = out.map((x) => x.maxDeg).sort((a, b) => a - b)
console.log('kept', out.length, 'dropped', dropped.length, dropped.slice(0, 40).join(', '), '| error deg: median', e[e.length >> 1], '90%', e[Math.floor(e.length * 0.9)], 'max', e.at(-1), '| radius known', out.filter((x) => x.radiusKm !== 2).length)
console.log(out.filter((x) => ['janus', 'epimetheus', 'elara', 'sycorax', 'puck', 'portia'].includes(x.id)).map((x) => `${x.id} ${x.maxDeg}`).join(' '))
writeFileSync(new URL('../public/data/minor-moons.json', import.meta.url), JSON.stringify({ source: 'JPL Horizons osculating elements, 1 January each year 2000-2050; names and discovery from JPL Solar System Dynamics', rows: out }))
