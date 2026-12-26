/**
 * Yearly osculating elements for every moon that has no fitted orbit, plus separate positions used only
 * to measure the error. One request at a time, as JPL asks, cached in tools/cache/minor-moons.
 *
 * Usage: node tools/fetch-minor-moons.ts   then   node tools/build-minor-moons.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('./cache/minor-moons/', import.meta.url))
mkdirSync(OUT, { recursive: true })
const list = JSON.parse(readFileSync(new URL('../public/data/satellites-extended.json', import.meta.url), 'utf8')).rows as (string | number)[][]

async function horizons(params: Record<string, string>): Promise<string[][]> {
  const u = new URL('https://ssd.jpl.nasa.gov/api/horizons.api')
  for (const [k, v] of Object.entries({ format: 'json', OBJ_DATA: 'NO', REF_PLANE: 'ECLIPTIC', CSV_FORMAT: 'YES', OUT_UNITS: 'KM-S', ...params })) u.searchParams.set(k, v)
  for (let i = 0; ; i++) {
    try {
      const j = (await (await fetch(u, { signal: AbortSignal.timeout(30_000) })).json()) as { result?: string }
      const body = j.result?.split('$$SOE')[1]?.split('$$EOE')[0]
      if (body) return body.trim().split('\n').map((l) => l.split(',').map((x) => x.trim()))
      if (i >= 1) throw new Error((j.result ?? 'empty').slice(-200).replace(/\s+/g, ' '))
    } catch (e) { if (i >= 2) throw e }
    await new Promise((r) => setTimeout(r, 1200 * (i + 1)))
  }
}

let done = 0
for (const [name, , naif] of list) {
  const file = `${OUT}${naif}.json`
  if (existsSync(file)) continue
  const at = { COMMAND: `'${naif}'`, CENTER: `'500@${String(naif)[0]}99'` }
  try {
    const el = await horizons({ ...at, EPHEM_TYPE: 'ELEMENTS', START_TIME: "'2000-01-01'", STOP_TIME: "'2050-01-01'", STEP_SIZE: "'1 y'" })
    const hold = await horizons({ ...at, EPHEM_TYPE: 'VECTORS', VEC_TABLE: "'1'", TLIST: [2454287.3, 2456001.8, 2458700.4, 2461188.6, 2464999.2, 2468111.7].map((j) => `'${j}'`).join(' ') })
    writeFileSync(file, JSON.stringify({ name, naif, el: el.map((r) => [r[0], ...r.slice(2, 12)].map(Number)), hold: hold.map((r) => [r[0], ...r.slice(2, 5)].map(Number)) }))
  } catch (e) { console.log('FAILED', name, naif, String(e).slice(0, 200)) }
  if (++done % 40 === 0) console.log(done, new Date().toISOString())
}
console.log('finished', done)
