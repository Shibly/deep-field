import { useEffect, useState } from 'react'
import type { SkyEvent } from '../ephemeris/events.ts'
import { keepEvents, keptEvents } from '../data/vault.ts'
import { Ruler } from './ruler.ts'

const years = new Map<number, SkyEvent[]>()
const waiting = new Map<number, ((e: SkyEvent[]) => void)[]>()
let worker: Worker | null = null

/** Events of one year, worked out off the main thread and kept between visits. */
export function loadEvents(year: number): Promise<SkyEvent[]> {
  const have = years.get(year)
  if (have) return Promise.resolve(have)
  const queue = waiting.get(year)
  if (queue) return new Promise((done) => queue.push(done))
  waiting.set(year, [])
  const settle = (y: number, events: SkyEvent[]) => {
    years.set(y, events)
    Ruler.events = [...years.values()].flat()
    for (const f of waiting.get(y) ?? []) f(events)
    waiting.delete(y)
  }
  if (!worker) {
    worker = new Worker(new URL('../workers/events.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (m: MessageEvent<{ year: number; events: SkyEvent[] }>) => {
      if (m.data.events.length > 0) void keepEvents(m.data.year, m.data.events)
      settle(m.data.year, m.data.events)
    }
  }
  void keptEvents<SkyEvent[]>(year).then((kept) => { if (kept) settle(year, kept); else worker!.postMessage(year) })
  return new Promise((done) => waiting.get(year)!.push(done))
}

export function useEvents(year: number): SkyEvent[] | null {
  const [found, set] = useState<{ year: number; events: SkyEvent[] } | null>(() => { const e = years.get(year); return e ? { year, events: e } : null })
  useEffect(() => { let live = true; void loadEvents(year).then((events) => { if (live) set({ year, events }) }); return () => { live = false } }, [year])
  return found?.year === year ? found.events : null
}
