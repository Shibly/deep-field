/**
 * Collects published distances of nebulae, clusters and galaxies from Wikidata (CC0).
 * Usage: node tools/fetch-dso-distances.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url))
const rows = JSON.parse(readFileSync(root('public/data/dso.json'), 'utf8')).rows as (string | number | null)[][]
mkdirSync(root('tools/cache/wikidata'), { recursive: true })
/** Parsecs in each unit of length Wikidata uses. */
const PC: Record<string, number> = { Q12129: 1, Q11929860: 1e3, Q3773454: 1e6, Q531: 1 / 3.261564 }

const codes = rows.flatMap((r) => [[String(r[0]), String(r[0])], ...(r[1] ? [[`M ${r[1]}`, String(r[0])], [`Messier ${r[1]}`, String(r[0])]] : [])])
const owner = new Map(codes as [string, string][])
const found = new Map<string, { pc: number; best: boolean }[]>()
const units: Record<string, number> = {}
const all = [...owner.keys()]
for (let i = 0; i < all.length; i += 200) {
  const query = `SELECT ?code ?amt ?unit ?rank WHERE { VALUES ?code { ${all.slice(i, i + 200).map((c) => JSON.stringify(c)).join(' ')} } ?item wdt:P528 ?code ; p:P2583 ?st . ?st psv:P2583 ?v ; wikibase:rank ?rank . ?v wikibase:quantityAmount ?amt ; wikibase:quantityUnit ?unit . }`
  const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query, format: 'json' }), headers: { 'User-Agent': 'static-data-build/1.0 (one-off catalogue query)' }, signal: AbortSignal.timeout(60_000) })
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`)
  for (const b of (await r.json()).results.bindings as Record<string, { value: string }>[]) {
    const unit = b.unit.value.split('/').pop()!, id = owner.get(b.code.value)!
    units[unit] = (units[unit] ?? 0) + 1
    if (!PC[unit] || b.rank.value.endsWith('DeprecatedRank') || !(Number(b.amt.value) > 0)) continue
    if (!found.has(id)) found.set(id, [])
    found.get(id)!.push({ pc: Number(b.amt.value) * PC[unit], best: b.rank.value.endsWith('PreferredRank') })
  }
}
const out: Record<string, number> = {}
for (const [id, list] of [...found].sort(([a], [b]) => a.localeCompare(b))) {
  const use = list.some((x) => x.best) ? list.filter((x) => x.best) : list
  const v = use.map((x) => x.pc).sort((a, b) => a - b)
  out[id] = Number(v[v.length >> 1].toPrecision(4))
}
writeFileSync(root('tools/cache/wikidata/distances.json'), JSON.stringify(out))
console.log(units, Object.keys(out).length, 'of', rows.length)
for (const r of rows.filter((x) => x[1]).sort((a, b) => Number(a[1]) - Number(b[1]))) console.log(`M${r[1]} ${r[2]} ${out[String(r[0])] ? `${(out[String(r[0])] * 3.26156).toPrecision(3)} ly` : 'none'}`)
