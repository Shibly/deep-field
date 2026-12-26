/**
 * Downloads orbital and physical data for asteroids, distant objects and comets from the JPL
 * Small-Body Database. One request at a time, cached in tools/cache/sbdb.
 *
 * Usage: node tools/fetch-smallbodies.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('./cache/sbdb/', import.meta.url))
mkdirSync(OUT, { recursive: true })
const COMMON = 'spkid,full_name,pdes,name,class,e,q,i,om,w,tp,epoch,diameter,rot_per,first_obs,condition_code'
const ASTEROID = `${COMMON},neo,pha,H,albedo,GM,density,spec_B,spec_T,diameter_sigma`

async function get(url: URL): Promise<any> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) })
    const j = await r.json().catch(() => null)
    if (r.ok && j && !j.message) return j
    if (i === 3) throw new Error(`${r.status} ${j?.message ?? ''} ${url}`)
    await new Promise((f) => setTimeout(f, 1500 * (i + 1)))
  }
}

async function query(name: string, fields: string, params: Record<string, string>) {
  const file = `${OUT}${name}.json`
  if (existsSync(file)) return
  const url = new URL('https://ssd-api.jpl.nasa.gov/sbdb_query.api')
  for (const [k, v] of Object.entries({ fields, 'full-prec': '1', ...params })) url.searchParams.set(k, v)
  const j = await get(url)
  writeFileSync(file, JSON.stringify({ fields: j.fields, data: j.data }))
  console.log(name, j.data.length)
}

const and = (...c: string[]) => JSON.stringify({ AND: c })
await query('main', ASTEROID, { 'sb-kind': 'a', 'sb-class': 'IMB,MBA,OMB,TJN', 'sb-cdata': and('H|LT|11.2') })
await query('distant', ASTEROID, { 'sb-kind': 'a', 'sb-class': 'TNO,CEN', 'sb-cdata': and('H|LT|6.8') })
await query('near', ASTEROID, { 'sb-kind': 'a', 'sb-group': 'neo', 'sb-cdata': and('H|LT|17.6') })
await query('comet', `${COMMON},M1,per`, { 'sb-kind': 'c', 'sb-cdata': and('q|LT|3.2', 'M1|LT|13') })

/** Well-known objects that the brightness cuts above would miss. */
const NAMED = ['101955', '162173', '99942', '25143', '65803', '3200', '4179', '2024 YR4', '90377', '2060', '10199', '486958',
  '152830', '1I', '2I', '3I', 'C/1995 O1', 'C/1996 B2', 'C/2020 F3', 'C/2023 A3', 'C/2006 P1', 'C/2014 UN271', '67P', '9P', '81P', '103P', '109P', '55P', '46P', '19P', '26P', '469219']
const file = `${OUT}named.json`
{
  const out: any[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  for (const s of NAMED) {
    if (out.some((o) => o.pdes === s)) continue
    const url = new URL('https://ssd-api.jpl.nasa.gov/sbdb.api')
    for (const [k, v] of Object.entries({ sstr: s, 'full-prec': '1', 'phys-par': '1', discovery: '1' })) url.searchParams.set(k, v)
    try {
      const j = await get(url)
      if (!j.object) { console.log('no single match', s); continue }
      const el = Object.fromEntries(j.orbit.elements.map((x: any) => [x.name, x.value]))
      const phys = Object.fromEntries((j.phys_par ?? []).map((x: any) => [x.name, x.value]))
      out.push({ ...el, ...phys, spkid: j.object.spkid, full_name: j.object.fullname, pdes: j.object.des, class: j.object.orbit_class.code, kind: j.object.kind,
        neo: j.object.neo, pha: j.object.pha, epoch: j.orbit.epoch, first_obs: j.orbit.first_obs, condition_code: j.orbit.condition_code, discovery: j.discovery })
    } catch (e) { console.log('FAILED', s, String(e).slice(0, 160)) }
  }
  writeFileSync(file, JSON.stringify(out))
  console.log('named', out.length)
}
