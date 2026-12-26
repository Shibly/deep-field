import { eventsOfYear } from '../ephemeris/events.ts'

self.onmessage = (e: MessageEvent<number>) => {
  try { self.postMessage({ year: e.data, events: eventsOfYear(e.data) }) } catch { self.postMessage({ year: e.data, events: [] }) }
}
