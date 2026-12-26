import { useEffect, useState } from 'react'
import type { SkyEvent } from '../ephemeris/events.ts'
import { Ruler } from './ruler.ts'

const years = new Map<number, SkyEvent[]>()
const waiting = new Map<number, ((e: SkyEvent[]) => void)[]>()
let worker: Worker | null = null

/** Events of one year, worked out off the main thread and kept. */
export function loadEvents(year: number): Promise<SkyEvent[]> {
  const have = years.get(year)
  if (have) return Promise.resolve(have)
  if (!worker) {
    worker = new Worker(new URL('../workers/events.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (m: MessageEvent<{ year: number; events: SkyEvent[] }>) => {
      years.set(m.data.year, m.data.events)
      Ruler.events = [...years.values()].flat()
      for (const f of waiting.get(m.data.year) ?? []) f(m.data.events)
      waiting.delete(m.data.year)
    }
  }
  return new Promise((done) => {
    const queue = waiting.get(year)
    if (queue) queue.push(done); else { waiting.set(year, [done]); worker!.postMessage(year) }
  })
}

export function useEvents(year: number): SkyEvent[] | null {
  const [found, set] = useState<{ year: number; events: SkyEvent[] } | null>(() => { const e = years.get(year); return e ? { year, events: e } : null })
  useEffect(() => { let live = true; void loadEvents(year).then((events) => { if (live) set({ year, events }) }); return () => { live = false } }, [year])
  return found?.year === year ? found.events : null
}
