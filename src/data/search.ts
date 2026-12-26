import { CORE_BODIES } from './bodies.ts'
import { type Catalogue, CLASS_NAMES, PROBE_NAMES } from './catalogue.ts'
import { typeOf } from './derive.ts'
import { FEATURES } from './features.ts'
import { MISSIONS } from './missions.ts'

export interface Entry { id: string; name: string; detail: string; group: string; keys: string; weight: number }

const GROUPS: Record<string, string> = { star: 'Sun', planet: 'Planets', dwarf: 'Dwarf planets', moon: 'Moons', asteroid: 'Asteroids', comet: 'Comets', probe: 'Spacecraft' }
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’'ʻ]/g, '')
const nameOf = (id: string) => CORE_BODIES.find((b) => b.id === id)?.name ?? id

const entry = (id: string, name: string, detail: string, group: string, weight: number, extra = ''): Entry => ({ id, name, detail, group, weight, keys: plain(`${name} ${extra}`) })

export function buildIndex(c: Catalogue | null): Entry[] {
  const out: Entry[] = CORE_BODIES.map((b) => entry(b.id, b.name, b.parent ? `Moon of ${nameOf(b.parent)}` : typeOf(b), GROUPS[b.kind], b.kind === 'star' || b.kind === 'planet' ? 10 : b.kind === 'dwarf' ? 8 : 6, b.designation))
  out.push(entry('saturn-rings', 'Saturn’s rings', 'Fly among the ice', 'Planets', 7))
  for (const f of FEATURES) out.push(entry(f.id, f.name, `${f.kind} on ${f.body === 'moon' ? 'the Moon' : nameOf(f.body)}`, 'Places', 6))
  for (const m of MISSIONS) out.push(entry(m.probe ?? `mission:${m.id}`, m.name, `${m.agency}, ${m.launched.slice(0, 4)}`, 'Missions', 5, m.targets.map((t) => t.body).join(' ')))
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
