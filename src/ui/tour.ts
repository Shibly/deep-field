import { TOURS, type Tour } from '../data/tours.ts'
import { type Settings, useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'

export const tourById = (id: string): Tour | undefined => TOURS.find((t) => t.id === id)

/** Applies one stop's layers over the user's own, remembering what was there. */
function dress(layers: Partial<Settings> = {}) {
  const { settings, before } = useStore.getState()
  if (!before) return
  const own = { ...settings, ...before.layers }
  const kept = Object.fromEntries((Object.keys(layers) as (keyof Settings)[]).map((k) => [k, own[k]])) as Partial<Settings>
  useStore.setState({ settings: { ...own, ...layers }, before: { ...before, layers: kept } })
}

export function startTour(id: string) {
  if (!tourById(id)) return
  const s = useStore.getState()
  const e = engine()
  const before = s.before ?? { layers: {}, scale: s.scale, leftOpen: s.leftOpen, rightOpen: s.rightOpen, ms: e?.clock.ms ?? s.nowMs, rate: s.rate, playing: s.playing, place: s.place }
  useStore.setState({ before, tour: { id, step: 0, playing: !matchMedia('(prefers-reduced-motion: reduce)').matches }, leftOpen: false, rightOpen: false, event: null, measure: null, dialog: null, immersive: false, flying: false, lenses: { heat: false, bare: false, storm: false } })
}

export function goToStop(step: number) {
  const { tour } = useStore.getState()
  const t = tour && tourById(tour.id)
  if (t && step >= 0 && step < t.stops.length) useStore.setState({ tour: { ...tour, step } })
}

/** Travels to the current stop. Resolves true once there. */
export async function visitStop(id: string, step: number): Promise<boolean> {
  const stop = tourById(id)?.stops[step], e = engine()
  if (!stop || !e) return false
  dress(stop.shot.layers)
  return e.show(stop.shot)
}

/** Ends the tour where it stands, and gives back the user's date, scale, layers and panels. */
export function endTour() {
  const { before, settings } = useStore.getState()
  const e = engine()
  if (e) e.drift = 0
  if (!before) { useStore.setState({ tour: null }); return }
  e?.halt()
  useStore.setState({ tour: null, before: null, settings: { ...settings, ...before.layers }, scale: before.scale, leftOpen: before.leftOpen, rightOpen: before.rightOpen, place: before.place, rate: before.rate, playing: before.playing })
  e?.clock.set(before.ms)
}
