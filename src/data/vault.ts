import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { PersistStorage, StorageValue } from 'zustand/middleware'

interface Schema extends DBSchema {
  files: { key: string; value: { stamp: string; body: unknown } }
  events: { key: string; value: unknown }
  preferences: { key: string; value: unknown }
}

/** Fingerprints of each data file and of the event finder, set when the site is built. Empty while developing, which turns the cache off. */
const STAMPS: Record<string, string> = typeof __STAMPS__ === 'undefined' ? {} : __STAMPS__

let opening: Promise<IDBPDatabase<Schema> | null> | null = null
/** The browser's own database, or null where it is blocked, as in some private windows. */
function vault(): Promise<IDBPDatabase<Schema> | null> {
  return (opening ??= Promise.race([
    openDB<Schema>('meridian', 1, {
      upgrade(db) { db.createObjectStore('files'); db.createObjectStore('events'); db.createObjectStore('preferences') },
      blocking(_now, _next, event) { (event.target as IDBDatabase).close(); opening = null },
      terminated() { opening = null },
    }).catch(() => null),
    new Promise<null>((done) => setTimeout(done, 2000, null)),
  ]))
}

/** A data file: from the database when it is the current edition, else from the site, else whatever older edition is at hand. */
export async function dataFile<T>(name: string, as: 'json' | 'arrayBuffer' = 'json'): Promise<T> {
  const stamp = STAMPS[name]
  const db = stamp ? await vault() : null
  const kept = await db?.get('files', name).catch(() => undefined)
  if (kept && kept.stamp === stamp) return kept.body as T
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}data/${name}`)
    if (!r.ok) throw new Error(`${name} ${r.status}`)
    const body = (await r[as]()) as T
    void db?.put('files', { stamp, body }, name).catch(() => undefined)
    return body
  } catch (e) {
    if (kept) return kept.body as T
    throw e
  }
}

const eventsKey = (year: number) => `${STAMPS.events}/${year}`
export async function keptEvents<T>(year: number): Promise<T | undefined> {
  if (!STAMPS.events) return undefined
  return (await (await vault())?.get('events', eventsKey(year)).catch(() => undefined)) as T | undefined
}
export async function keepEvents(year: number, events: unknown) {
  const db = STAMPS.events ? await vault() : null
  if (!db) return
  try {
    // Years worked out by an older edition go, and the store never grows without end.
    const keys = await db.getAllKeys('events')
    if (keys.length > 400 || keys.some((k) => !k.startsWith(`${STAMPS.events}/`))) await db.clear('events')
    await db.put('events', events, eventsKey(year))
  } catch { /* A full disk only means the year is worked out again next time. */ }
}

/** Keeps preferences in the database, or in local storage where there is none. Writes only what changed, one at a time. */
export function preferences<S extends object>(): PersistStorage<S> {
  let last: S | null = null, next: { name: string; value: StorageValue<S> } | null = null, busy = false
  let unsaved: { name: string; value: StorageValue<S> } | null = null
  // A page that closes before its last write has landed leaves it in local storage, which needs no waiting.
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { if (unsaved) try { localStorage.setItem(unsaved.name, JSON.stringify(unsaved.value)) } catch { /* Not remembered. */ } })
  const same = (a: S | null, b: S) => a !== null && (Object.keys(b) as (keyof S)[]).every((k) => Object.is(a[k], b[k]) || (k === 'settings' && JSON.stringify(a[k]) === JSON.stringify(b[k])))
  const write = async () => {
    if (busy) return
    busy = true
    while (next) {
      const { name, value } = next
      next = null
      try {
        const db = await vault()
        if (db) { await db.put('preferences', value, name); localStorage.removeItem(name) } else localStorage.setItem(name, JSON.stringify(value))
        if (unsaved?.value === value) unsaved = null
      } catch { /* Storage is full or forbidden: the visit still works, it is just not remembered. */ }
    }
    busy = false
  }
  return {
    async getItem(name) {
      try {
        const db = await vault(), left = JSON.parse(localStorage.getItem(name) ?? 'null') as StorageValue<S> | null
        if (left && db) { await db.put('preferences', left, name); localStorage.removeItem(name) }
        return left ?? ((await db?.get('preferences', name)) as StorageValue<S> | undefined) ?? null
      } catch { return null }
    },
    setItem(name, value) {
      if (same(last, value.state)) return
      last = value.state; unsaved = next = { name, value }
      void write()
    },
    async removeItem(name) { await (await vault())?.delete('preferences', name).catch(() => undefined); try { localStorage.removeItem(name) } catch { /* Nothing kept there. */ } },
  }
}
