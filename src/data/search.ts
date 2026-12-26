import { CORE_BODIES } from './bodies.ts'
import { type Catalogue, CLASS_NAMES, PROBE_NAMES } from './catalogue.ts'
import { typeOf } from './derive.ts'
import { FEATURES } from './features.ts'
import { MISSIONS } from './missions.ts'
import { TOURS } from './tours.ts'
import { type SkyData, codeName, deepName, kindName, starDesignation, starName } from './skydata.ts'

export interface Entry { id: string; name: string; detail: string; group: string; keys: string; weight: number }

const GROUPS: Record<string, string> = { star: 'Sun', planet: 'Planets', dwarf: 'Dwarf planets', moon: 'Moons', asteroid: 'Asteroids', comet: 'Comets', probe: 'Spacecraft' }
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’'ʻ]/g, '')
const nameOf = (id: string) => CORE_BODIES.find((b) => b.id === id)?.name ?? id

const entry = (id: string, name: string, detail: string, group: string, weight: number, extra = ''): Entry => ({ id, name, detail, group, weight, keys: plain(`${name} ${extra}`) })

export function buildIndex(c: Catalogue | null, sky: SkyData | null = null): Entry[] {
  const out: Entry[] = CORE_BODIES.map((b) => entry(b.id, b.name, b.parent ? `Moon of ${nameOf(b.parent)}` : typeOf(b), GROUPS[b.kind], b.kind === 'star' || b.kind === 'planet' ? 10 : b.kind === 'dwarf' ? 8 : 6, b.designation))
  out.push(entry('saturn-rings', 'Saturn’s rings', 'Fly among the ice', 'Planets', 7))
  for (const f of FEATURES) out.push(entry(f.id, f.name, `${f.kind} on ${f.body === 'moon' ? 'the Moon' : nameOf(f.body)}`, 'Places', 6))
  for (const m of MISSIONS) out.push(entry(m.probe ?? `mission:${m.id}`, m.name, `${m.agency}, ${m.launched.slice(0, 4)}`, 'Missions', 5, m.targets.map((t) => t.body).join(' ')))
  for (const t of TOURS) out.push(entry(`tour:${t.id}`, t.name, 'Guided tour', 'Tours', 5, 'tour'))
  if (sky) {
    out.push(entry('dso:galaxy', 'Milky Way', 'Our galaxy, from outside', 'Galaxies', 8))
    for (const k of sky.constellations) out.push(entry(`con:${k.id}`, k.name, `Constellation, ${k.en}`, 'Constellations', 6, k.en))
    for (const s of sky.stars) {
      if (!s.name && (s.mag > 5 || !starDesignation(s, sky.con))) continue
      out.push(entry(s.id, starName(s, sky.con), `Star in ${sky.con.get(s.con)?.name ?? s.con}`, 'Stars', s.name ? 5 - Math.max(0, s.mag) * 0.4 : 1, `${s.name ? starDesignation(s, sky.con) : ''} ${s.hip ? `hip ${s.hip}` : ''}`))
    }
    for (const d of sky.deep) out.push(entry(d.id, deepName(d), `${kindName(d)}${d.messier && d.name ? `, Messier ${d.messier}` : d.name ? `, ${codeName(d)}` : ''}`, 'Deep sky', d.name ? 5 : d.messier ? 4 : 0, `${codeName(d)} ${d.code} ${d.messier ? `messier ${d.messier} m${d.messier} m ${d.messier}` : ''} ${d.aliases.join(' ')}`))
  }
  if (c) {
    const have = new Set(out.map((e) => e.id))
    for (const id of Object.keys(c.probes)) if (!have.has(id)) out.push(entry(id, PROBE_NAMES[id], 'Spacecraft', 'Missions', 5))
    for (const m of c.moons) out.push(entry(m.id, m.name, `Moon of ${nameOf(m.parent)}`, 'Moons', 3))
    for (const r of c.small) out.push(entry(r.id, r.name, CLASS_NAMES[r.class] ?? 'Small body', GROUPS[r.kind], r.kind === 'dwarf' ? 8 : r.id in c.tables ? 5 : 2, r.designation))
  }
  return out
}

/** Ranks whole names first, then beginnings of names, then beginnings of words, then anything inside. */
export function search(index: Entry[], query: string, limit = 40): Entry[] {
  const q = plain(query.trim())
  if (!q) return []
  const words = q.split(/\s+/)
  const hits: { e: Entry; s: number }[] = []
  for (const e of index) {
    if (!words.every((w) => e.keys.includes(w))) continue
    const s = e.keys === q || e.keys.startsWith(`${q} `) ? 100 : e.keys.startsWith(q) ? 60 : e.keys.includes(` ${q}`) ? 35 : 8
    hits.push({ e, s: s + e.weight * 2 - e.name.length * 0.05 })
  }
  return hits.sort((a, b) => b.s - a.s).slice(0, limit).map((h) => h.e)
}
